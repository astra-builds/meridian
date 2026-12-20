/* Which delays contributed, and what there is to discuss with the buyer. The days
   are code's, worked out by running the projection again without each delay. The request to the buyer is written by
   code too; a manager approves it and a person sends it. */
import { useState } from "react";
import { fmt, useStatusColor } from "../components/panels";
import { Button, Field, Source, inputClass } from "../ui/controls";
import { MOST_DELAYS, approvalsOf, causesOf, type Approval, type Causes as Found, type Side } from "../../server/domain/causes.js";
import { evidenceOf, lastTold, noticeText, type Check } from "../../server/domain/evidence.js";
import { costBasis, costRequestOf, costRequestText, mostToAsk } from "../../server/domain/costRequest.js";
import type { DecisionEffect } from "../../server/domain/decision.js";
import { inputsChanged } from "../../server/domain/decision.js";
import { dayName } from "../../server/domain/format.js";
import { can } from "../../server/domain/permissions.js";
import Evidence from "./Evidence";
import { nameOf, stamp, useWorld, type Item } from "./world";

const days = (n: number) => `${n} working ${n === 1 ? "day" : "days"}`;
/* Who chose a supplier and where a delay began are recorded. Who answers for it under the contract is not, and is never guessed. */
const ORIGIN = (key: string, side: Side) => (key === "floor" ? "Began on our floor" : `Began at the supplier · chosen by ${side === "buyer" ? "the buyer" : "us"}`);

export default function Causes({ item }: { item: Item }) {
  const { state, persona, today } = useWorld();
  const live = causesOf(state.rows, item.order, today, item.health);
  /* Once the plan is booked the dates move, so what was kept with the decision speaks. */
  const saved = (costBasis(state.rows, item.order.id)?.effect as DecisionEffect | undefined)?.causes ?? null;
  const found = live ?? saved;
  const approvals = approvalsOf(state.rows, item.order.id, today);
  const records = can(persona, "approvals", item.order) && !item.health.closed;
  if (!found && !approvals.length && !records) return null;
  return (
    <section aria-label="Contributing delays" className="border hair-dark bg-coal">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b hair-dark px-5 py-4">
        <h3 className="mono text-amber">Contributing delays · Estimated</h3>
        {found && <span className="mono !text-[11px] text-ivory/60">{live ? `${days(found.days)} late now` : "As it stood when the plan was decided"}</span>}
      </header>
      {found && <Split found={found} item={item} />}
      {live && live.causes.length > 0 && can(persona, "see_money", item.order) && <EvidenceCheck found={live} item={item} />}
      <Approvals item={item} list={approvals} records={records} />
    </section>
  );
}

function Split({ found, item }: { found: Found; item: Item }) {
  const color = useStatusColor();
  const { withoutBuyer: without, other, shared } = found;
  /* A decision kept before shared days were worked out says so and shows what it was made on. */
  const earlier = shared === undefined;
  return (
    <div className="border-b hair-dark p-5">
      {without && (
        <p className="display text-[1.5rem] leading-tight">
          With the buyer's supplier on time: {dayName(without.likely)}, {without.days === 0 ? "as agreed" : without.days < 0 ? `${days(-without.days)} early` : `${days(without.days)} late`}
          {found.missesVessel && (without.makesVessel ? <em style={{ color: color("ok") }}> and on the vessel</em> : <em style={{ color: color("risk") }}> and still off the vessel</em>)}.
        </p>
      )}
      <ul className={without ? "mt-4 space-y-4" : "space-y-4"}>
        {found.causes.map((c) => {
          const spread = c.range && c.range.low !== c.range.high ? c.range : null;
          return (
            <li key={c.key} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 text-[14px] leading-snug">
              <span>
                <span className="display block text-[2rem] leading-none" style={{ color: c.days ? color(c.side === "buyer" ? "warn" : "risk") : undefined }}>
                  {spread ? `${spread.low} to ${spread.high}` : (c.days ?? "—")}
                </span>
                <span className="mono !text-[10px] text-ivory/60">{c.days === 1 && !spread ? "day" : "days"}</span>
              </span>
              <div>
                <p>{c.title}</p>
                <p className="mono mt-1 !text-[10px] text-ivory/65">{ORIGIN(c.key, c.side)}</p>
                {c.days === null && <p className="mt-1 text-[12.5px] text-ivory/65">Cannot be estimated without this delay.</p>}
                {c.days === 0 && !spread && <p className="mt-1 text-[12.5px] text-ivory/65">On its own this does not move the finish date.</p>}
                {c.days !== null && c.days < 0 && <p className="mt-1 text-[12.5px]" style={{ color: color("warn") }}>Removing this delay makes the estimate {days(-c.days)} later. That is unusual. Check its records.</p>}
                {spread && <p className="mt-1 text-[12.5px] text-ivory/65">It overlaps another delay. Alone it accounts for {days(c.days!)}.</p>}
                <ul className="mt-1 space-y-1">
                  {c.facts.map((f) => (
                    <li key={f.text} className="text-[13px] text-ivory/75">
                      {f.text}
                      <span className="block text-[12px] text-ivory/55">{f.source}</span>
                      <Evidence reference={f.evidence} health={item.health} />
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          );
        })}
      </ul>
      <div className={`space-y-1 text-[13px] text-ivory/75 ${found.causes.length ? "mt-4 border-t hair-dark pt-3" : ""}`}>
        {!!shared && found.causes.length > 1 && <p>{shared < 0 ? "These overlap. Do not add them up." : `${days(shared)} come back only if more than one is put right.`}</p>}
        {found.causes.length > MOST_DELAYS && <p>There are too many delays to work out how far each overlaps the others.</p>}
        <p>
          {other === null
            ? "How much they add together cannot be estimated."
            : other > 0
              ? found.causes.length ? `${days(other)} not explained by any recorded delay.` : "No recorded delay explains this. The plan itself runs past the agreed date."
              : other < 0
                ? `Without these delays the order would have finished ${days(-other)} before the agreed date. The plan had room, and the delays used it.`
                : "The recorded delays account for all the late days."}
        </p>
        <p className="text-[12.5px] text-ivory/60">Liability is not assessed here. Check your order terms.</p>
        {earlier && <p className="text-[12.5px] text-ivory/60">Worked out with the earlier method, when this plan was decided.</p>}
      </div>
      <Source label="How is this worked out?">
        The projection is run again without each delay, then without every combination of them. The figure is how many working days earlier the order would finish. A range is the least and the most a delay adds across those combinations. Shared days are never split between people. These are estimates from recorded dates. They do not establish a cause.
      </Source>
    </div>
  );
}

/* What is on record for each delay and what is missing, while it can still be got. */
const MARK: Record<Check["state"], { sign: string; word: string; tone: "ok" | "warn" | null }> = { kept: { sign: "✓", word: "Kept", tone: "ok" }, missing: { sign: "✗", word: "Missing", tone: "warn" }, check: { sign: "?", word: "To look up", tone: null } };
function EvidenceCheck({ found, item }: { found: Found; item: Item }) {
  const { state, persona, today } = useWorld();
  const color = useStatusColor();
  const list = evidenceOf(state.rows, item.order, found, today);
  const missing = list.flatMap((e) => e.checks).filter((c) => c.state === "missing").length;
  return (
    <section aria-label="Evidence check" className="border-b hair-dark p-5">
      <p className="mono !text-[11px] text-ivory/70">Evidence check{missing > 0 && <span style={{ color: color("warn") }}> · {missing} missing</span>}</p>
      <div className="mt-3 grid gap-4 xl:grid-cols-2">
        {list.map((e) => (
          <div key={e.key} className="min-w-0">
            <p className="text-[13.5px]">{e.title}</p>
            <ul className="mt-1.5 space-y-1.5">
              {e.checks.map((c) => (
                <li key={c.text} className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2 text-[12.5px] leading-snug text-ivory/75">
                  <span aria-hidden style={{ color: MARK[c.state].tone ? color(MARK[c.state].tone!) : undefined }}>{MARK[c.state].sign}</span>
                  <span>
                    <span className="sr-only">{MARK[c.state].word}: </span>
                    {c.text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {can(persona, "approve_email", item.order) && <Notice found={found} item={item} />}
    </section>
  );
}

function Notice({ found, item }: { found: Found; item: Item }) {
  const { state, run, warn, busy } = useWorld();
  const [copied, setCopied] = useState(false);
  const body = noticeText({ order: item.order, buyer: item.buyer, sender: nameOf(state.rows, item.order.merchandiserId), causes: found });
  const last = lastTold(state.rows, item.order.id);
  const sent = last?.kind === "notice" && last.body === body ? last : null;
  /* Once the plan itself has gone to the buyer, an early notice is too late to be one. */
  if (last?.kind === "buyer_email") return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
    } catch {
      warn("The browser blocked copying. Select the text and copy it.");
    }
  };
  return (
    <details className="mt-4">
      <summary className="mono cursor-pointer !text-[11px] text-amber">{sent ? "Early notice approved" : "Tell the buyer early"}</summary>
      <div className="mt-3 space-y-3">
        <Letter body={body} note={sent ? `Approved ${stamp(sent.decidedAt!)}` : "Draft, written by code from the records. No cost and no request"} />
        {sent ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button look="accent" onClick={copy}>{copied ? "Copied" : "Copy notice"}</Button>
            <p className="text-[12px] text-ivory/55">Meridian sends nothing.</p>
          </div>
        ) : (
          <Button disabled={busy} onClick={() => run({ type: "notice", po: item.po, seen: body }, "Notice approved. Copy it into your mail client.")}>Approve this notice</Button>
        )}
      </div>
    </details>
  );
}

/* Dated evidence. It adds no days: the projection does not model approvals. */
function Approvals({ item, list, records }: { item: Item; list: Approval[]; records: boolean }) {
  const { run, busy, today, state } = useWorld();
  const color = useStatusColor();
  const blank = { item: "", sentOn: today, answerDue: "", answeredOn: "" };
  const [draft, setDraft] = useState(blank);
  const set = (change: Partial<typeof blank>) => setDraft((d) => ({ ...d, ...change }));
  return (
    <div className="p-5">
      <p className="mono !text-[11px] text-ivory/70">What the buyer had to approve</p>
      <p className="mt-1 text-[12.5px] text-ivory/60">Kept as dated evidence. No days are counted for these.</p>
      {list.length > 0 && (
        <ul className="mt-3 space-y-2">
          {list.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b hair-dark pb-2 text-[13px] last:border-0">
              <span>
                {a.item}
                <span className="block text-[12px] text-ivory/60">
                  Sent {dayName(a.sentOn)} · due {dayName(a.answerDue)} · {a.answeredOn ? `answered ${dayName(a.answeredOn)}` : "not answered"} · {nameOf(state.rows, a.recordedBy)}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="mono !text-[11px]" style={{ color: a.lateDays ? color("warn") : undefined }}>
                  {a.lateDays ? `${days(a.lateDays)} late` : a.answeredOn ? "On time" : "Waiting"}
                </span>
                {records && !a.answeredOn && (
                  <Button look="quiet" disabled={busy} onClick={() => run({ type: "approval", po: item.po, item: a.item, sentOn: a.sentOn, answerDue: a.answerDue, answeredOn: today, replaces: a.id! }, "Answer recorded")}>
                    Answered today
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {records && (
        <details className="mt-3">
          <summary className="mono cursor-pointer !text-[11px] text-amber">Record something sent for approval</summary>
          <form
            className="mt-3 grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run({ type: "approval", po: item.po, item: draft.item, sentOn: draft.sentOn, answerDue: draft.answerDue, answeredOn: draft.answeredOn || null, replaces: null }, "Approval recorded")) setDraft(blank);
            }}
          >
            <Field label="What was sent">{(id) => <input id={id} required maxLength={60} className={inputClass} value={draft.item} onChange={(e) => set({ item: e.target.value })} placeholder="Lab dip, navy" />}</Field>
            <Field label="Sent on">{(id) => <input id={id} type="date" required max={today} className={inputClass} value={draft.sentOn} onChange={(e) => set({ sentOn: e.target.value })} />}</Field>
            <Field label="Answer due">{(id) => <input id={id} type="date" required min={draft.sentOn} className={inputClass} value={draft.answerDue} onChange={(e) => set({ answerDue: e.target.value })} />}</Field>
            <Field label="Answered (if so)">{(id) => <input id={id} type="date" min={draft.sentOn} max={today} className={inputClass} value={draft.answeredOn} onChange={(e) => set({ answeredOn: e.target.value })} />}</Field>
            <Button type="submit" look="outline" disabled={busy || !draft.item.trim() || !draft.answerDue}>
              Save
            </Button>
          </form>
        </details>
      )}
    </div>
  );
}

export function CostRequest({ item }: { item: Item }) {
  const { state, persona, today } = useWorld();
  const decision = costBasis(state.rows, item.order.id);
  const most = mostToAsk(decision);
  if (!decision || most === null) return null;
  const { request, reply } = costRequestOf(state.rows, decision.id!);
  const { causes } = decision.effect as DecisionEffect;
  const sent = request?.status === "approved" ? request : null;
  if (!sent && decision.status === "approved" && inputsChanged(state.rows, item.order, decision, today)) return null;
  const asked = (request?.effect as { amount: number } | undefined)?.amount;
  return (
    <section aria-label="Cost to discuss with the buyer" className="border hair-dark bg-coal p-5">
      <h3 className="mono text-amber">Cost to discuss with the buyer</h3>
      <p className="display mt-2 text-[1.8rem] leading-none">
        {reply ? `The buyer pays $${fmt((reply.effect as { amount: number }).amount)} of $${fmt(most)}` : `$${fmt(most)} added after a supplier the buyer chose moved its date`}
      </p>
      <p className="mt-2 text-[13px] text-ivory/65">Without that delay, the order was projected to make its vessel. This is evidence for a conversation, not a ruling on the contract.{causes?.oursAlone && " Without only your own delays it would also have made the vessel, and the request says so."}</p>
      {reply && <p className="mt-2 text-[13px] text-ivory/80">“{reply.body}” · {nameOf(state.rows, reply.createdBy)}, {stamp(reply.decidedAt!)}</p>}
      {sent ? <Sent item={item} body={sent.body} at={stamp(sent.decidedAt!)} asked={asked!} answered={!!reply} /> : <Prepare key={request?.id ?? "new"} item={item} decision={decision} most={most} suggested={request ? { amount: asked!, by: nameOf(state.rows, request.createdBy) } : null} manager={persona.role === "manager"} />}
    </section>
  );
}

function Prepare({ item, decision, most, suggested, manager }: { item: Item; decision: NonNullable<ReturnType<typeof costBasis>>; most: number; suggested: { amount: number; by: string } | null; manager: boolean }) {
  const { state, run, busy, today } = useWorld();
  const [typed, setTyped] = useState(String(suggested?.amount ?? most));
  const amount = /^\d+$/.test(typed.trim()) ? Number(typed) : 0;
  const ok = amount >= 1 && amount <= most;
  const { inputs, causes } = decision.effect as DecisionEffect;
  const body = ok ? costRequestText({ order: item.order, buyer: item.buyer, sender: nameOf(state.rows, item.order.merchandiserId), inputs, causes: causes!, approvals: approvalsOf(state.rows, item.order.id, today), amount }) : "";
  if (suggested && !manager) return <p className="mt-4 text-[13px] text-ivory/75">A request for ${fmt(suggested.amount)} is waiting for the manager.</p>;
  return (
    <div className="mt-4 space-y-3">
      {suggested && <p className="text-[13px] text-ivory/75">{suggested.by} suggests asking for ${fmt(suggested.amount)}.</p>}
      <div className="max-w-[16rem]">
        <Field label="Ask the buyer to pay ($)" hint={ok ? undefined : `A whole amount from 1 to ${fmt(most)}`}>
          {(id) => <input id={id} inputMode="numeric" className={inputClass} value={typed} onChange={(e) => setTyped(e.target.value)} />}
        </Field>
      </div>
      {ok && <Letter body={body} note="Draft, written by code from the records" />}
      <Button disabled={busy || !ok} onClick={() => run({ type: "cost_request", po: item.po, amount, seen: body }, manager ? "Request approved. Copy it into your mail client." : "Sent to the manager")}>
        {manager ? "Approve this request" : "Send to the manager"}
      </Button>
    </div>
  );
}

function Sent({ item, body, at, asked, answered }: { item: Item; body: string; at: string; asked: number; answered: boolean }) {
  const { persona, run, warn, busy } = useWorld();
  const [copied, setCopied] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const given = /^\d+$/.test(amount.trim()) ? Number(amount) : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
    } catch {
      warn("The browser blocked copying. Select the text and copy it.");
    }
  };
  return (
    <div className="mt-4 space-y-3">
      <Letter body={body} note={`Approved ${at} · asks for $${fmt(asked)}`} />
      <div className="flex flex-wrap items-center gap-3">
        <Button look="accent" onClick={copy}>
          {copied ? "Copied" : "Copy request"}
        </Button>
        <p className="text-[12px] text-ivory/55">Meridian sends nothing.</p>
      </div>
      {!answered && can(persona, "cost_reply", item.order) && (
        <form
          className="grid items-end gap-3 border-t hair-dark pt-4 sm:grid-cols-[10rem_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            if (given !== null) void run({ type: "cost_reply", po: item.po, amount: given, note }, "Answer recorded");
          }}
        >
          <Field label="They will pay ($)">{(id) => <input id={id} inputMode="numeric" className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0 if refused" />}</Field>
          <Field label="Their answer on the cost">{(id) => <input id={id} maxLength={200} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          <Button type="submit" disabled={busy || given === null || given > asked || !note.trim()}>
            Record answer
          </Button>
        </form>
      )}
    </div>
  );
}

const Letter = ({ body, note }: { body: string; note: string }) => (
  <details className="border hair-dark" open>
    <summary className="mono cursor-pointer px-4 py-2.5 !text-[11px] text-ivory/70">{note}</summary>
    <p className="whitespace-pre-line break-words border-t hair-dark p-4 text-[13.5px] leading-relaxed text-ivory/85">{body}</p>
  </details>
);
