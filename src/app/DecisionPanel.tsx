/* The decision and the buyer email. A manager approves the option; the
   merchandiser approves the email and sends it from their own mail client. */
import { useState } from "react";
import { SOURCE_LABEL, askOpening } from "./api";
import { useStatusColor } from "../components/panels";
import { Button, Field, inputClass } from "../ui/controls";
import { buyerAgreed, carriedOut, decisionOf, emailOf, inputsChanged, type DecisionEffect, type EmailEffect } from "../../server/domain/decision.js";
import { draftEmail, emailText, templateOpening } from "../../server/domain/email.js";
import { dayName } from "../../server/domain/format.js";
import { can } from "../../server/domain/permissions.js";
import { nameOf, stamp, useWorld, type Item } from "./world";

export default function DecisionPanel({ item }: { item: Item }) {
  const { state, persona, today } = useWorld();
  const color = useStatusColor();
  const decision = decisionOf(state.rows, item.order.id);
  if (!decision) {
    const past = carriedOut(state.rows, item.order.id);
    if (!past) return null;
    return (
      <section className="border hair-dark bg-coal p-5">
        <p className="mono text-amber">Decision · booked</p>
        <p className="display mt-2 text-[1.8rem] leading-none">{past.title}</p>
        <p className="mono mt-2 !text-[11px] normal-case tracking-normal text-ivory/60">
          Approved by {nameOf(state.rows, past.decidedBy)}, {stamp(past.decidedAt!)} · rebooked {stamp(past.executedAt!)}
        </p>
      </section>
    );
  }
  if (item.health.closed) return null;
  const was = (decision.effect as DecisionEffect).inputs;
  const approved = decision.status === "approved";
  const stale = approved && inputsChanged(state.rows, item.order, decision, today);
  return (
    <section aria-label="Decision" className="border hair-dark bg-coal p-5">
      <p className="mono text-amber">Decision</p>
      <p className="display mt-2 text-[1.8rem] leading-none">{was.title}</p>
      <p className="mono mt-2 !text-[11px] normal-case tracking-normal text-ivory/60">
        {approved ? `Approved by ${nameOf(state.rows, decision.decidedBy)}, ${stamp(decision.decidedAt!)}` : `Suggested by ${nameOf(state.rows, decision.createdBy)}, waiting for the manager`}
        {decision.body === "to_propose" && " · to propose to the buyer"}
      </p>
      {!approved && can(persona, "decide", item.order) && <Verdict item={item} option={was.option} title={was.title} />}
      {stale ? (
        <p role="alert" className="mt-3 border-l-2 pl-3 text-[13px]" style={{ borderColor: color("warn"), color: color("warn") }}>
          {item.options.needed ? "Inputs changed, review. The figures or dates behind this decision are no longer the same." : "No longer needed: the order is now projected to make what is booked."}
        </p>
      ) : (
        approved && <EmailDraft key={decision.id + String(buyerAgreed(state.rows, item.order.id, was.buyer))} item={item} decisionId={decision.id} />
      )}
      {approved && !stale && item.options.needed && can(persona, "settle", item.order) && (was.option === "overtime" ? <p className="mt-4 text-[13px] text-ivory/65">Overtime keeps the booked dates. The order stays At risk until the floor reports show the faster pace.</p> : <Settle key={decision.id} item={item} inputs={was} />)}
    </section>
  );
}

/* The buyer's answer. Agreeing books the plan, and the dates on the order move to it. */
function Settle({ item, inputs }: { item: Item; inputs: DecisionEffect["inputs"] }) {
  const { run, busy, today } = useWorld();
  const last = inputs.departures.at(-1)!;
  /* The vessel's departure is not the factory's date, so a sea plan starts from the projection. */
  const [date, setDate] = useState(inputs.option === "next_vessel" ? (inputs.projected ?? "") : last.date);
  const [note, setNote] = useState("");
  const settle = (agreed: boolean) => run({ type: "settle", po: item.po, agreed, date: agreed ? date : null, note }, agreed ? "Rebooked. The order now runs to the agreed date." : "Refusal recorded. The manager chooses again.");
  return (
    <form
      className="mt-4 space-y-3 border hair-dark p-4"
      onSubmit={(e) => {
        e.preventDefault();
        settle(true);
      }}
    >
      <p className="mono !text-[11px] text-amber">{inputs.buyer ? "The buyer's reply" : "Book this plan"}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={inputs.option === "next_vessel" ? "Agreed ex-factory date" : "Agreed date the last pieces fly"} hint={`Now ${dayName(item.order.exFactoryDate)}`}>
          {(id) => <input id={id} type="date" required min={today} className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <Field label={inputs.buyer ? "What they said" : "Note (optional)"}>{(id) => <input id={id} className={inputClass} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !date}>
          {inputs.buyer ? "They agreed: rebook the order" : "Rebook the order"}
        </Button>
        {inputs.buyer && (
          <Button look="quiet" disabled={busy || !note.trim()} onClick={() => settle(false)}>
            They refused
          </Button>
        )}
      </div>
      {inputs.buyer && <p className="text-[12px] text-ivory/55">To record a refusal, write what they said first.</p>}
    </form>
  );
}

function Verdict({ item, option, title }: { item: Item; option: DecisionEffect["inputs"]["option"]; title: string }) {
  const { persona, run, busy } = useWorld();
  const [reason, setReason] = useState("");
  return (
    <div className="mt-3 space-y-3">
      <Button disabled={busy} onClick={() => run({ type: "decision", po: item.po, option }, `${title} approved`)}>
        Approve the suggestion
      </Button>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (can(persona, "decide", item.order)) run({ type: "reject", po: item.po, reason }, "Suggestion rejected");
        }}
      >
        <div className="min-w-[14rem] flex-1">
          <Field label="Or reject it, saying why">{(id) => <input id={id} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        </div>
        <Button type="submit" look="quiet" disabled={busy || !reason.trim()}>
          Reject
        </Button>
      </form>
    </div>
  );
}

function EmailDraft({ item, decisionId }: { item: Item; decisionId: string }) {
  const { state, persona, run, warn, busy } = useWorld();
  const [copied, setCopied] = useState(false);
  const [drafted, setDrafted] = useState<Awaited<ReturnType<typeof askOpening>> | null>(null);
  const [asking, setAsking] = useState(false);
  const inputs = (decisionOf(state.rows, item.order.id)!.effect as DecisionEffect).inputs;
  const sent = emailOf(state.rows, decisionId);
  /* A freshly written opening wins, then the approved one, then the template. */
  const opening = drafted?.opening ?? (sent?.effect as EmailEffect | undefined)?.opening ?? null;
  const email = draftEmail({ order: item.order, buyer: item.buyer, sender: nameOf(state.rows, item.order.merchandiserId), needsBuyer: !!inputs.buyer, departures: inputs.departures, late: inputs.late, buyerAgreed: buyerAgreed(state.rows, item.order.id, inputs.buyer), opening });
  const text = emailText(email);
  const approved = sent?.body === text;
  const template = !opening || opening === templateOpening(item.buyer, item.order.style);
  const rewrite = async () => {
    setAsking(true);
    try {
      setDrafted(await askOpening(persona.id, item.po));
      setCopied(false);
    } catch (error) {
      warn((error as Error).message);
    } finally {
      setAsking(false);
    }
  };
  const mine = can(persona, "approve_email", item.order);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="mt-4 border hair-dark">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b hair-dark px-4 py-2.5">
        <span className="mono !text-[11px] text-ivory/80">Buyer email · {email.kind === "request" ? "request" : "notice"}</span>
        <span className="mono !text-[11px] text-ivory/55">{approved ? `Approved ${stamp(sent.decidedAt!)}` : "Draft, not approved"}</span>
      </div>
      <div className="space-y-3 p-4 text-[14px] leading-relaxed">
        <p className="font-medium">{email.subject}</p>
        <Part label={drafted ? SOURCE_LABEL[drafted.source] : template ? "Template" : "Model text, approved"}>{email.opening}</Part>
        <Part label="Written by code from the approved decision">
          {[...email.facts.map((f) => `• ${f}`), "", email.commitment].join("\n")}
        </Part>
        <p className="whitespace-pre-line text-ivory/85">{email.closing}</p>
      </div>
      <div className="flex flex-wrap gap-2 border-t hair-dark p-4">
        {!approved && mine && (
          <>
            <Button disabled={busy} onClick={() => run({ type: "email", po: item.po, opening, seen: text }, "Email approved. Copy it into your mail client.")}>
              Approve this email
            </Button>
            <Button look="quiet" disabled={asking} onClick={rewrite}>
              {asking ? "Writing…" : "Draft the opening"}
            </Button>
          </>
        )}
        {approved && (
          <Button look="accent" onClick={copy}>
            {copied ? "Copied" : "Copy email"}
          </Button>
        )}
        {!mine && <p className="text-[12px] text-ivory/55">The order's merchandiser approves and sends this.</p>}
        <p className="w-full text-[12px] text-ivory/55">Meridian sends nothing. No cost, rate or price goes into this email.</p>
      </div>
    </div>
  );
}

function Part({ label, children }: { label: string; children: string }) {
  return (
    <div className="border-l hair-dark pl-3">
      <p className="mono !text-[10px] text-ivory/50">{label}</p>
      <p className="mt-1 whitespace-pre-line text-ivory/85">{children}</p>
    </div>
  );
}
