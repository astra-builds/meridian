"""Pipecat function-calling tools for Meridian (read, navigate, dry-run stage)."""

from __future__ import annotations

import math
import uuid
from datetime import date, timedelta
from typing import Any, Awaitable, Callable

from pipecat.adapters.llm.schemas.function_schema import FunctionSchema
from pipecat.adapters.llm.schemas.tools_schema import ToolsSchema
from pipecat.services.llm_service import FunctionCallParams

from meridian_client import MeridianApiError, MeridianClient

SCREEN_PATHS = {
    "today": "/app",
    "orders": "/app/order",
    "new_order": "/app/new",
    "materials": "/app/materials",
    "floor": "/app/floor",
    "analytics": "/app/analytics",
    "setup": "/app/setup",
}

_STAGE_ORDER = ("cutting", "sewing", "finishing", "packing")
_STAGE_LEAD = {"cutting": 6, "sewing": 3, "finishing": 1, "packing": 0}


def _is_working_day(iso_date: str, holidays: set[str]) -> bool:
    """Working days skip Fridays (weekday == 4) and listed holidays."""
    return date.fromisoformat(iso_date).weekday() != 4 and iso_date not in holidays


def _add_working_days(iso_date: str, n: int, holidays: set[str]) -> str:
    """Move n working days forward (n > 0) or back (n < 0)."""
    d = date.fromisoformat(iso_date)
    step = 1 if n >= 0 else -1
    left = abs(int(n))
    steps = 0
    while left > 0:
        if steps >= 3660:
            raise ValueError("Working day range exceeded.")
        d += timedelta(days=step)
        steps += 1
        if d.weekday() != 4 and d.isoformat() not in holidays:
            left -= 1
    return d.isoformat()


def _next_working_day(iso_date: str, holidays: set[str]) -> str:
    """Return iso_date if working day, otherwise the next working day."""
    d = date.fromisoformat(iso_date)
    for _ in range(3660):
        s = d.isoformat()
        if d.weekday() != 4 and s not in holidays:
            return s
        d += timedelta(days=1)
    raise ValueError("No working day found in range.")


def _suggest_plan(qty: int, ex_factory_date: str, holidays: set[str]) -> list[dict[str, Any]]:
    """Mirror server/domain/plan.ts: work back from ex-factory across 8 working days per stage."""
    last = ex_factory_date if _is_working_day(ex_factory_date, holidays) else _add_working_days(ex_factory_date, -1, holidays)
    daily = max(1, math.ceil(qty / 8))
    stage_days = math.ceil(qty / max(1, daily))
    return [
        {"stage": stage, "start": _add_working_days(last, -_STAGE_LEAD[stage] - stage_days + 1, holidays), "daily": daily}
        for stage in _STAGE_ORDER
    ]


def _match_entity(items: list[dict[str, Any]], query: str) -> dict[str, Any] | None:
    """Match an entity case-insensitively by id, exact name, or substring."""
    q = query.strip().lower()
    if not q:
        return None
    for item in items:
        if str(item.get("id", "")).strip().lower() == q:
            return item
    for item in items:
        if str(item.get("name", "")).strip().lower() == q:
            return item
    for item in items:
        name = str(item.get("name", "")).strip().lower()
        if name and (q in name or name in q):
            return item
    return None


def build_system_prompt(summary: dict[str, Any], language: str = "auto") -> str:
    persona = summary.get("persona", {})
    role = persona.get("role", "merchandiser")
    name = persona.get("name", "User")
    today = summary.get("today", "")
    lang = (language or "auto").strip().lower()
    if lang == "bn":
        lang_note = (
            "The user selected Bangla (বাংলা). Understand Bangla, Banglish, and English speech naturally, and ALWAYS reply warmly, "
            "conversationaly, and concisely in natural colloquial Bangladeshi Bangla (ঢাকার স্বাভাবিক কথ্য বাংলা, 1 to 3 short spoken sentences) "
            "written cleanly in Bangla script with no markdown or asterisks."
        )
    elif lang == "en":
        lang_note = "Reply warmly and concisely in plain spoken English (1 to 3 short sentences) with no markdown."
    else:
        lang_note = (
            "Understand colloquial Bangladeshi Bangla (বাংলা), Banglish (romanized Bangla), and English seamlessly. "
            "Match the user's spoken language naturally: if they speak Bangla or Banglish, reply warmly and conversationally in "
            "colloquial Bangladeshi Bangla (1 to 3 short spoken sentences) written cleanly in Bangla script; "
            "if they speak English, reply warmly and concisely in English. Do not use markdown or asterisks."
        )
    role_note = (
        "You are speaking with a Floor Operator. They do not see money, freight rates, options, conditions, decisions, or buyer emails."
        if role == "operator"
        else "Never invent or guess dollar costs, rates, or FOB figures; navigate to the order screen if the user needs exact financial breakdowns."
    )
    return (
        f"You are Meridian's voice assistant for {name} (role: {role}). Today's date is {today}.\n"
        f"{lang_note}\n"
        "Tool calls MUST use exact English Meridian schema values (e.g. PO-2048, cutting, sewing, finishing, packing).\n"
        "In spoken Bangla replies, write everything in natural Bangla script so it sounds native when read aloud — "
        "for example: পিও ২০৪৮, কাটিং, সুইং, ফিনিশিং, প্যাকিং, ঝুঁকিতে আছে, নজরে আছে, ঠিক আছে, কনফার্ম — avoid mixing raw English labels.\n"
        "In spoken English replies, use Meridian's exact terms: Order, PO number, Stage (cutting, sewing, finishing, packing), Line, "
        "Production report, Supplier promise, Receipt, At risk, Watch, On track, Option, Condition, Decision.\n"
        "Always call tools to read live records — never guess quantities, dates, or order statuses.\n"
        "To create a new order, ALWAYS call stage_new_order with po_number, buyer, style, qty, and ex_factory_date (plus optional factory, merchandiser, route).\n"
        "To change any other record, ALWAYS call stage_command with the exact Meridian command JSON. "
        "When stage_new_order or stage_command succeeds, read back the summary and tell the user to click Confirm on screen. "
        "NEVER say a change is already saved until a confirmation event confirms the user clicked Confirm.\n"
        f"{role_note}"
    )


class MeridianTools:
    def __init__(
        self,
        client: MeridianClient,
        emit_ui: Callable[[dict[str, Any]], Awaitable[None]],
    ):
        self.client = client
        self.emit_ui = emit_ui
        self.pending_proposals: dict[str, dict[str, Any]] = {}

    def schemas(self) -> ToolsSchema:
        return ToolsSchema(
            standard_tools=[
                FunctionSchema(
                    name="get_workspace_summary",
                    description="Read all scoped active orders, risks, stage progress, materials, and master lists.",
                    properties={},
                    required=[],
                ),
                FunctionSchema(
                    name="get_order_detail",
                    description="Read full scoped details for one PO number (stages, risks, materials, and if permitted: conditions, options, standing decision).",
                    properties={"po": {"type": "string", "description": "PO number, e.g. PO-2048"}},
                    required=["po"],
                ),
                FunctionSchema(
                    name="explain_options",
                    description="Fetch code-checked trade-off explanations for an order's options (Manager/Merchandiser only).",
                    properties={"po": {"type": "string", "description": "PO number, e.g. PO-2048"}},
                    required=["po"],
                ),
                FunctionSchema(
                    name="draft_buyer_email",
                    description="Draft the buyer email opening for an order with an approved decision (Merchandiser only).",
                    properties={"po": {"type": "string", "description": "PO number, e.g. PO-2048"}},
                    required=["po"],
                ),
                FunctionSchema(
                    name="navigate_screen",
                    description="Open a screen in the Meridian browser UI (today, orders, order, new_order, materials, floor, analytics, setup).",
                    properties={
                        "screen": {"type": "string", "enum": ["today", "orders", "order", "new_order", "materials", "floor", "analytics", "setup"]},
                        "po": {"type": "string", "description": "Optional PO number when screen is order or edit"},
                    },
                    required=["screen"],
                ),
                FunctionSchema(
                    name="stage_new_order",
                    description=(
                        "Stage creating a new order via dry-run preview (resolving buyer, factory, merchandiser, "
                        "8-working-day stage plan, and default sea shipment). Requires user Confirm click to save."
                    ),
                    properties={
                        "po_number": {"type": "string", "description": "Unique PO number, e.g. PO-2110"},
                        "buyer": {"type": "string", "description": "Buyer name or ID"},
                        "style": {"type": "string", "description": "Garment style name, e.g. Utility jacket"},
                        "qty": {"type": "integer", "description": "Total order quantity in pieces (> 0)"},
                        "ex_factory_date": {"type": "string", "description": "Agreed ex-factory date (YYYY-MM-DD, working day >= today)"},
                        "factory": {"type": "string", "description": "Optional factory name or ID (defaults to first factory)"},
                        "merchandiser": {"type": "string", "description": "Optional merchandiser name or ID"},
                        "route": {"type": "string", "description": "Optional shipping route (defaults to CGP -> HAM)"},
                        "vessel": {"type": "string", "description": "Optional vessel name (defaults to To be named)"},
                        "cutoff": {"type": "string", "description": "Optional vessel cut-off YYYY-MM-DD"},
                        "etd": {"type": "string", "description": "Optional vessel departure YYYY-MM-DD"},
                    },
                    required=["po_number", "buyer", "style", "qty", "ex_factory_date"],
                ),
                FunctionSchema(
                    name="stage_command",
                    description=(
                        "Validate and stage any Meridian write command via dry-run preview without saving yet. "
                        "Supported command.type values: report, promise, arrival, correct_arrival, reject, figure, "
                        "condition, ready, decision, email, settle, ship, undo_ship, order_create, order_edit, setup, remove. "
                        "For report: {type:'report', po, draft:{stage, lineId, reportDate, good, reject, rework, downtimeMin}, unusual?, correction?}. "
                        "For promise: {type:'promise', requirementId, qty, date, via:'phone'|'email'|'in_person', note, replaces}. "
                        "For arrival: {type:'arrival', requirementId, qty, note}. "
                        "For condition: {type:'condition', po, kind, state:'unknown'|'confirmed'|'not_allowed'}. "
                        "For decision: {type:'decision', po, option:'overtime'|'air'|'split'|'next_vessel'}. "
                        "For setup: {type:'setup', record:{kind:'buyer'|'supplier'|'factory'|'line'|'person'|'holiday', id:null, name, ...}} "
                        "(supplier adds supplies:'fabric'|'trim'|'yarn'; factory adds sewingLines; line adds factoryId,stage; person adds role,factoryId; holiday adds date). "
                        "For remove: {type:'remove', kind, id}. "
                        "For reject: {type:'reject', po, reason}. "
                        "For settle: {type:'settle', po, agreed:boolean, date:string|null, note}. "
                        "For ship: {type:'ship', po, qty, mode:'sea'|'air'|'split', date, final:boolean, note}."
                    ),
                    properties={
                        "command": {
                            "type": "object",
                            "description": "Exact Meridian Command JSON object matching shared/commands.ts.",
                        }
                    },
                    required=["command"],
                ),
                FunctionSchema(
                    name="cancel_pending_command",
                    description="Cancel a previously staged command proposal in the UI.",
                    properties={"proposal_id": {"type": "string"}},
                    required=["proposal_id"],
                ),
            ]
        )

    def register(self, llm: Any) -> None:
        llm.register_function("get_workspace_summary", self.handle_workspace_summary)
        llm.register_function("get_order_detail", self.handle_order_detail)
        llm.register_function("explain_options", self.handle_explain_options)
        llm.register_function("draft_buyer_email", self.handle_draft_email)
        llm.register_function("navigate_screen", self.handle_navigate)
        llm.register_function("stage_new_order", self.handle_stage_new_order)
        llm.register_function("stage_command", self.handle_stage_command)
        llm.register_function("cancel_pending_command", self.handle_cancel)

    async def handle_workspace_summary(self, params: FunctionCallParams) -> None:
        try:
            data = await self.client.get_summary()
            orders = data.get("orders", [])
            compact_orders = [
                {
                    "poNumber": o.get("poNumber"),
                    "buyer": o.get("buyer"),
                    "style": o.get("style"),
                    "factory": o.get("factory"),
                    "qty": o.get("qty"),
                    "exFactoryDate": o.get("exFactoryDate"),
                    "severity": o.get("severity"),
                    "slipDays": o.get("slipDays"),
                    "projectedLikely": (o.get("projected") or {}).get("likely"),
                    "risks": [r.get("title") for r in o.get("risks", []) if isinstance(r, dict) and r.get("title")],
                }
                for o in orders
            ]
            compact = {
                "persona": data.get("persona"),
                "today": data.get("today"),
                "own": data.get("own"),
                "aiMode": data.get("aiMode"),
                "shippedCount": data.get("shippedCount"),
                "counts": {
                    "total": len(orders),
                    "at_risk": sum(1 for o in orders if o.get("severity") == "at_risk"),
                    "watch": sum(1 for o in orders if o.get("severity") == "watch"),
                    "on_track": sum(1 for o in orders if o.get("severity") == "on_track"),
                },
                "orders": compact_orders,
                "buyers": data.get("buyers", []),
                "suppliers": data.get("suppliers", []),
                "factories": data.get("factories", []),
                "lines": data.get("lines", []),
                "merchandisers": data.get("merchandisers", []),
                "holidays": data.get("holidays", []),
            }
            await params.result_callback(compact)
        except MeridianApiError as exc:
            await params.result_callback({"error": exc.message})

    async def handle_order_detail(self, params: FunctionCallParams) -> None:
        po = str(params.arguments.get("po", "")).strip()
        try:
            summary = await self.client.get_summary()
            norm = po.lower().replace(" ", "-")
            match = next(
                (
                    o
                    for o in summary.get("orders", [])
                    if o["poNumber"].lower() == po.lower()
                    or o["poNumber"].lower() == norm
                    or o["poNumber"].lower().endswith(f"-{norm}")
                ),
                None,
            )
            if not match:
                await params.result_callback({"error": f"Order {po} not found in your scope."})
                return
            await params.result_callback(match)
        except MeridianApiError as exc:
            await params.result_callback({"error": exc.message})

    async def handle_explain_options(self, params: FunctionCallParams) -> None:
        po = str(params.arguments.get("po", "")).strip()
        try:
            await params.result_callback(await self.client.explain_options(po))
        except MeridianApiError as exc:
            await params.result_callback({"error": exc.message})

    async def handle_draft_email(self, params: FunctionCallParams) -> None:
        po = str(params.arguments.get("po", "")).strip()
        try:
            await params.result_callback(await self.client.draft_email(po))
        except MeridianApiError as exc:
            await params.result_callback({"error": exc.message})

    async def handle_navigate(self, params: FunctionCallParams) -> None:
        screen = str(params.arguments.get("screen", "today"))
        po = str(params.arguments.get("po", "")).strip()
        path = f"/app/order/{po}" if screen == "order" and po else SCREEN_PATHS.get(screen, "/app")
        await self.emit_ui({"type": "meridian:navigate", "path": path})
        await params.result_callback({"ok": True, "path": path})

    async def _preview_and_stage(self, command: dict[str, Any], params: FunctionCallParams) -> None:
        try:
            preview = await self.client.preview_command(command)
        except MeridianApiError as exc:
            await params.result_callback({"ok": False, "error": exc.message})
            return
        if not preview.get("ok"):
            await params.result_callback({"ok": False, "error": preview.get("error", "Command rejected.")})
            return

        proposal_id = uuid.uuid4().hex[:12]
        proposal = {
            "proposalId": proposal_id,
            "command": preview["command"],
            "summary": preview["summary"],
            "po": preview.get("po"),
            "warnings": preview.get("warnings", []),
            "preview": preview.get("preview"),
        }
        self.pending_proposals[proposal_id] = proposal
        await self.emit_ui({"type": "meridian:proposal", **proposal})
        await params.result_callback(
            {
                "ok": True,
                "proposalId": proposal_id,
                "summary": proposal["summary"],
                "warnings": proposal["warnings"],
                "preview": proposal.get("preview"),
                "instruction": "Read back the summary and any warnings concisely, and ask the user to click Confirm on screen.",
            }
        )

    async def _build_new_order_command(self, args: dict[str, Any]) -> tuple[dict[str, Any] | None, str | None]:
        summary = await self.client.get_summary()
        persona = summary.get("persona", {})
        if persona.get("role") == "operator":
            return None, "Your role cannot enter orders."

        po_number = str(args.get("po_number") or args.get("poNumber") or "").strip().replace(" ", "-")
        if not po_number:
            return None, "Missing PO number (e.g. PO-2110)."

        style = str(args.get("style") or "").strip()
        if not style:
            return None, "Missing garment style name (e.g. Utility jacket)."

        raw_qty = args.get("qty")
        if isinstance(raw_qty, bool) or raw_qty is None:
            return None, "Quantity (qty) must be a positive whole number."
        try:
            qty_num = float(raw_qty)
            qty = int(qty_num)
        except (TypeError, ValueError):
            return None, "Quantity (qty) must be a positive whole number."
        if qty_num != qty or qty < 1 or qty > 1_000_000:
            return None, "Quantity (qty) must be a whole number between 1 and 1,000,000."

        ex_factory_date = str(args.get("ex_factory_date") or args.get("exFactoryDate") or "").strip()
        try:
            date.fromisoformat(ex_factory_date)
        except ValueError:
            return None, "ex_factory_date must be a valid YYYY-MM-DD date."

        today = str(summary.get("today") or "")
        if today and ex_factory_date < today:
            return None, f"Ex-factory date {ex_factory_date} is in the past (today is {today})."

        holidays = {str(h["date"]) for h in summary.get("holidays", []) if isinstance(h, dict) and h.get("date")}
        if not _is_working_day(ex_factory_date, holidays):
            next_wd = _next_working_day(ex_factory_date, holidays)
            return None, f"{ex_factory_date} is a day off (Friday or holiday). Try {next_wd} instead."

        buyers = [b for b in summary.get("buyers", []) if isinstance(b, dict)]
        buyer_query = str(args.get("buyer") or args.get("buyerId") or "").strip()
        buyer_obj = _match_entity(buyers, buyer_query)
        if not buyer_obj:
            names = ", ".join(str(b.get("name", "")) for b in buyers if b.get("name"))
            return None, f"Buyer '{buyer_query}' not found. Available buyers: {names}." if buyer_query else f"Specify a buyer ({names})."

        factories = [f for f in summary.get("factories", []) if isinstance(f, dict)]
        factory_query = str(args.get("factory") or args.get("factoryId") or "").strip()
        if factory_query:
            factory_obj = _match_entity(factories, factory_query)
            if not factory_obj:
                names = ", ".join(str(f.get("name", "")) for f in factories if f.get("name"))
                return None, f"Factory '{factory_query}' not found. Available factories: {names}."
        elif factories:
            factory_obj = factories[0]
        else:
            return None, "No factories are configured."

        merchandisers = [m for m in summary.get("merchandisers", []) if isinstance(m, dict)]
        if persona.get("role") == "merchandiser":
            merchandiser_id = str(persona.get("id", ""))
        else:
            merch_query = str(args.get("merchandiser") or args.get("merchandiserId") or "").strip()
            if merch_query:
                merch_obj = _match_entity(merchandisers, merch_query)
                if not merch_obj:
                    names = ", ".join(str(m.get("name", "")) for m in merchandisers if m.get("name"))
                    return None, f"Merchandiser '{merch_query}' not found. Available merchandisers: {names}."
                merchandiser_id = str(merch_obj["id"])
            elif merchandisers:
                merchandiser_id = str(merchandisers[0]["id"])
            else:
                return None, "No merchandisers are configured."

        raw_stages = args.get("stages")
        stages = raw_stages if isinstance(raw_stages, list) and len(raw_stages) == 4 else _suggest_plan(qty, ex_factory_date, holidays)

        raw_ship = args.get("shipment") if isinstance(args.get("shipment"), dict) else {}
        route = str(args.get("route") or raw_ship.get("route") or "").strip() or "CGP → HAM"
        vessel = str(args.get("vessel") or raw_ship.get("vessel") or "").strip() or "To be named"
        cutoff = str(args.get("cutoff") or raw_ship.get("cutoff") or "").strip() or _add_working_days(ex_factory_date, 2, holidays)
        try:
            cutoff_date = date.fromisoformat(cutoff)
        except ValueError:
            return None, "cutoff must be a valid YYYY-MM-DD date."
        if cutoff < ex_factory_date:
            return None, f"Vessel cut-off ({cutoff}) cannot be before ex-factory date ({ex_factory_date})."

        etd = str(args.get("etd") or raw_ship.get("etd") or "").strip() or (cutoff_date + timedelta(days=2)).isoformat()
        try:
            date.fromisoformat(etd)
        except ValueError:
            return None, "etd must be a valid YYYY-MM-DD date."
        if etd < cutoff:
            return None, f"Vessel departure ({etd}) cannot be before cut-off ({cutoff})."

        colours = args.get("colours") if isinstance(args.get("colours"), list) else []
        materials = args.get("materials") if isinstance(args.get("materials"), list) else []

        return {
            "type": "order_create",
            "order": {
                "poNumber": po_number,
                "buyerId": str(buyer_obj["id"]),
                "merchandiserId": merchandiser_id,
                "factoryId": str(factory_obj["id"]),
                "style": style,
                "qty": qty,
                "exFactoryDate": ex_factory_date,
                "colours": colours,
                "materials": materials,
                "stages": stages,
                "shipment": {
                    "route": route,
                    "vessel": vessel,
                    "cutoff": cutoff,
                    "etd": etd,
                    "mode": "sea",
                    "rest": None,
                    "next": None,
                },
            },
        }, None

    async def handle_stage_new_order(self, params: FunctionCallParams) -> None:
        try:
            command, err = await self._build_new_order_command(dict(params.arguments))
        except MeridianApiError as exc:
            await params.result_callback({"ok": False, "error": exc.message})
            return
        if err or not command:
            await params.result_callback({"ok": False, "error": err or "Could not build order."})
            return
        await self._preview_and_stage(command, params)

    async def handle_stage_command(self, params: FunctionCallParams) -> None:
        command = params.arguments.get("command")
        if not isinstance(command, dict):
            await params.result_callback({"ok": False, "error": "Command must be a JSON object."})
            return
        if command.get("type") == "setup":
            if "record" not in command and "kind" in command:
                rec = {k: v for k, v in command.items() if k != "type"}
                rec.setdefault("id", None)
                command = {"type": "setup", "record": rec}
            elif isinstance(command.get("record"), dict) and "id" not in command["record"]:
                command = {**command, "record": {**command["record"], "id": None}}
        elif command.get("type") == "order_create":
            order = command.get("order")
            ship = order.get("shipment") if isinstance(order, dict) else None
            complete = (
                isinstance(order, dict)
                and all(order.get(k) for k in ("poNumber", "buyerId", "merchandiserId", "factoryId", "style", "exFactoryDate"))
                and isinstance(order.get("qty"), int)
                and isinstance(order.get("stages"), list)
                and len(order.get("stages", [])) == 4
                and isinstance(ship, dict)
                and all(ship.get(k) for k in ("route", "vessel", "cutoff", "etd"))
            )
            if not complete:
                merged = {k: v for k, v in command.items() if k not in ("type", "order")}
                if isinstance(order, dict):
                    merged.update(order)
                try:
                    built, err = await self._build_new_order_command(merged)
                except MeridianApiError as exc:
                    await params.result_callback({"ok": False, "error": exc.message})
                    return
                if err or not built:
                    await params.result_callback({"ok": False, "error": err or "Command rejected."})
                    return
                command = built
        await self._preview_and_stage(command, params)

    async def handle_cancel(self, params: FunctionCallParams) -> None:
        proposal_id = str(params.arguments.get("proposal_id", "")).strip()
        existed = self.pending_proposals.pop(proposal_id, None) is not None
        await self.emit_ui({"type": "meridian:cancelled", "proposalId": proposal_id})
        await params.result_callback({"ok": True, "cancelled": existed})

    def mark_resolved(self, proposal_id: str) -> None:
        self.pending_proposals.pop(proposal_id, None)
