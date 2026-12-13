/* "What needs me today?" first, then the factory read views. */
import { AnimatePresence, motion } from "framer-motion";
import { useNavigate } from "react-router";
import { ChangesPanel, MaterialsPanel, NetworkPanel, OrdersPanel, ProductionPanel, ShipmentsPanel, useStatusColor } from "../components/panels";
import { Button, CtaMark, Kpi } from "../ui/controls";
import { may } from "../../server/domain/permissions.js";
import type { Status } from "../data";
import { current } from "../../server/domain/history.js";
import { decisionOf, emailOf, inputsChanged, type DecisionEffect } from "../../server/domain/decision.js";
import { changesOf, linesOf, materialRowsOf, networkOf, shipmentsOf } from "./panelData";
import { panelOrder, useWorld, type Item, type World } from "./world";

type Task = { key: string; po: string; ask: string; detail: string; status: Status; state: "todo" | "waiting" | "done"; cta: string; go: string };
const STATE_RANK = { todo: 0, waiting: 1, done: 2 } as const;

/** The one thing this persona should do about an order, if any. */
function taskFor(item: Item, { state, persona, today }: World): Task | null {
  const { order, po, health, options, status } = item;
  const base = { key: order.id, po, status, go: `/app/order/${po}`, detail: health.risks[0]?.reasons[0]?.text ?? "" };
  const decision = decisionOf(state.rows, order.id);
  if (decision) {
    const sent = emailOf(state.rows, decision.id);
    const title = decision.title.toLowerCase();
    if (decision.status === "pending_approval")
      return persona.role === "manager" ? { ...base, ask: `Approve: ${title}`, state: "todo", cta: "Review" } : { ...base, ask: `Suggested: ${title}`, state: "waiting", cta: "Open" };
    if (inputsChanged(state.rows, order, decision, today) && options.needed)
      return { ...base, ask: "Inputs changed since approval", state: persona.role === "operator" ? "waiting" : "todo", cta: "Review" };
    if (persona.role === "merchandiser" && !sent) return { ...base, ask: `Approve the buyer email: ${title}`, state: "todo", cta: "Draft" };
    /* Approved and sent: the plan is not real until it is booked. */
    if (decision.status === "approved" && (decision.effect as DecisionEffect).inputs.option !== "overtime" && options.needed)
      return persona.role === "merchandiser" ? { ...base, ask: (decision.effect as DecisionEffect).inputs.buyer ? "Record the buyer's reply" : `Book it: ${title}`, state: "todo", cta: "Open" } : { ...base, ask: `Decided: ${title}`, state: "waiting", cta: "Open" };
    return { ...base, ask: options.needed ? `Decided: ${title}` : `No longer needed: ${title}`, state: "done", cta: "Open" };
  }
  /* Packed and still here, or past its departure date. */
  const packed = health.stages.at(-1)?.good ?? 0;
  const shipment = state.rows.shipments.find((s) => s.orderId === order.id);
  if (persona.role === "merchandiser" && packed > health.shipped && (packed >= order.qty || (shipment && shipment.etd <= today)))
    return { ...base, ask: "Record what has left", detail: `${(packed - health.shipped).toLocaleString("en-US")} packed pieces are not recorded as shipped.`, state: "todo", cta: "Record" };
  if (options.needed) {
    const split = options.options.find((o) => o.id === "split");
    const confirmed = current(state.rows.dispatchConfirmations.filter((c) => c.orderId === order.id)).length > 0;
    if (persona.role === "operator") return split?.estimate && !confirmed ? { ...base, ask: "Confirm what can be ready by the cut-off", state: "todo", cta: "Confirm" } : null;
    if (persona.role === "manager") return { ...base, ask: "Choose how to ship this order", state: "todo", cta: "Decide" };
    return { ...base, ask: "Compare the options and check the conditions", state: "todo", cta: "Open" };
  }
  return status === "ok" ? null : { ...base, ask: status === "risk" ? "At risk" : "Keep an eye on this order", state: "todo", cta: "Open" };
}

export default function Today() {
  const world = useWorld();
  const navigate = useNavigate();
  const { items, shipped, state, persona, today } = world;
  const color = useStatusColor();
  const open = (po: string) => navigate(`/app/order/${po}`);
  const tasks = items
    .flatMap((i) => taskFor(i, world) ?? [])
    .sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || Number(a.status === "warn") - Number(b.status === "warn"));
  const todo = tasks.filter((t) => t.state === "todo").length;
  const risk = items.filter((i) => i.status === "risk").length;
  const watch = items.filter((i) => i.status === "warn").length;
  const late = items.filter((i) => i.health.slipDays > 0).length;
  const deciding = items.filter((i) => i.options.needed && decisionOf(state.rows, i.order.id)?.status !== "approved").length;
  const orders = items.map(panelOrder);
  const scope = persona.role === "manager" ? "All factories" : persona.role === "operator" ? "Your factory" : "Your orders";

  if (!items.length && !shipped.length) return <FirstSteps />;
  return (
    <div className="space-y-3">
      <section aria-labelledby="today-h" className="cc-edge border hair-dark bg-coal">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b hair-dark px-4 py-3">
          <h2 id="today-h" className="display text-[1.55rem] leading-none">
            {todo ? (
              <>
                {todo} {todo === 1 ? "thing needs" : "things need"} you <em className="text-amber">today</em>
              </>
            ) : (
              "You're clear for now"
            )}
          </h2>
          <span className="mono !text-[11px] text-ivory/55">Most urgent first</span>
        </header>
        <ol>
          <AnimatePresence initial={false}>
            {tasks.map((t, i) => (
              <motion.li key={t.key} layout transition={{ type: "spring", stiffness: 260, damping: 30 }} className="border-b hair-dark last:border-b-0">
                <button type="button" onClick={() => navigate(t.go)} className={`group grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 text-left transition-colors hover:bg-ivory/[0.04] ${t.state !== "todo" ? "opacity-60" : ""}`}>
                  <span className="flex h-6 w-6 items-center justify-center self-start border font-mono text-[11px] md:self-center" style={{ borderColor: color(t.state === "done" ? "ok" : t.status), color: color(t.state === "done" ? "ok" : t.status) }}>
                    {t.state === "done" ? "✓" : String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] leading-snug">
                      {t.ask}
                      <span className="ml-2 whitespace-nowrap font-mono text-[11px] text-ivory/55">{t.po}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[13px] text-ivory/60">{t.detail}</span>
                  </span>
                  <span className={`mono flex items-center gap-2 !text-[11px] ${t.state === "todo" ? "text-amber" : "text-ivory/60"}`}>
                    {t.state === "waiting" ? "Waiting" : t.cta} <CtaMark />
                  </span>
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi i={0} label="Orders in flight" value={String(items.length)} sub={shipped.length ? `${scope} · ${shipped.length} shipped` : scope} />
        <Kpi i={1} label="At risk" value={String(risk)} sub={`Watch ${watch}`} tone={risk ? "risk" : "ok"} />
        <Kpi i={2} label="Projected late" value={String(late)} sub="Estimated · ex-factory after promise" tone={late ? "warn" : "ok"} />
        <Kpi i={3} label="Waiting for a decision" value={String(deciding)} sub="What is booked would be missed" tone={deciding ? "risk" : "ok"} />
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="lg:col-span-7"><OrdersPanel orders={orders} onSelect={open} compact /></div>
        <div className="min-h-[340px] lg:col-span-5"><NetworkPanel interactive orders={orders} graph={networkOf(state.rows, items)} /></div>
        <div className="lg:col-span-4"><ProductionPanel {...linesOf(state.rows, items, persona, today)} /></div>
        <div className="lg:col-span-4"><MaterialsPanel materials={materialRowsOf(state.rows, items)} /></div>
        <div className="lg:col-span-4"><ChangesPanel changes={changesOf(state.rows, [...items, ...shipped], persona, today)} kicker="Newest first" /></div>
        <div className="lg:col-span-12"><ShipmentsPanel shipments={shipmentsOf(state.rows, items, today)} /></div>
      </div>
    </div>
  );
}

/** What an empty company needs, in order, ticked off from the records. */
function FirstSteps() {
  const { state, persona } = useWorld();
  const navigate = useNavigate();
  const { rows } = state;
  const company = may(persona, "manage_company");
  const steps = [
    { ask: "Add a factory and its lines", done: rows.factories.length > 0, go: "/app/setup", mine: company },
    { ask: "Add a merchandiser", done: rows.personas.some((p) => p.role === "merchandiser"), go: "/app/setup", mine: company },
    { ask: "Add an operator for the factory", done: rows.personas.some((p) => p.role === "operator"), go: "/app/setup", mine: company },
    { ask: "Enter the first order", done: false, go: "/app/new", mine: may(persona, "edit_orders") },
  ];
  const next = steps.find((s) => !s.done && s.mine);
  return (
    <section className="cc-edge mx-auto max-w-[720px] border hair-dark bg-coal p-6">
      <h2 className="display text-[1.8rem] leading-none">No orders yet</h2>
      <ol className="mt-5 space-y-3">
        {steps.map((s, i) => (
          <li key={s.ask} className={`flex items-center gap-3 text-[15px] ${s.done ? "text-ivory/50" : ""}`}>
            <span aria-hidden className="flex h-6 w-6 items-center justify-center border hair-dark font-mono text-[11px]">
              {s.done ? "✓" : i + 1}
            </span>
            {s.ask}
            {s.done && <span className="sr-only">(done)</span>}
          </li>
        ))}
      </ol>
      {next ? (
        <Button className="mt-6" onClick={() => navigate(next.go)}>
          {next.ask}
        </Button>
      ) : (
        <p className="mt-6 text-[13px] text-ivory/65">The manager or a merchandiser does these steps.</p>
      )}
    </section>
  );
}
