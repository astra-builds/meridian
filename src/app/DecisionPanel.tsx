/* The decision and the buyer email. A manager approves the option; the
   merchandiser approves the email and sends it from their own mail client. */
import { useState } from "react";
import { useStatusColor } from "../components/panels";
import { Button } from "../ui/controls";
import { draftEmail, emailText } from "../../server/domain/email.js";
import { current } from "../../server/domain/history.js";
import { OPTION_TITLES } from "../../server/domain/options.js";
import { can } from "../../server/domain/permissions.js";
import { approveEmail, chooseOption, decisionOf, emailOf, inputsChanged, type DecisionEffect } from "./store";
import { nameOf, stamp, useWorld, type Item } from "./world";

export default function DecisionPanel({ item }: { item: Item }) {
  const { state, persona, done } = useWorld();
  const color = useStatusColor();
  const decision = decisionOf(state.rows, item.order.id);
  if (!decision) return null;
  const was = (decision.effect as DecisionEffect).inputs;
  const approved = decision.status === "approved";
  const stale = approved && inputsChanged(state.rows, item.order, decision);
  return (
    <section className="border hair-dark bg-coal p-5">
      <p className="mono text-amber">Decision</p>
      <p className="display mt-2 text-[1.8rem] leading-none">{OPTION_TITLES[was.option]}</p>
      <p className="mono mt-2 !text-[11px] normal-case tracking-normal text-ivory/60">
        {approved ? `Approved by ${nameOf(state.rows, decision.decidedBy)}, ${stamp(decision.decidedAt!)}` : `Suggested by ${nameOf(state.rows, decision.createdBy)}, waiting for the manager`}
        {decision.body === "to_propose" && " · to propose to the buyer"}
      </p>
      {!approved && can(persona, "decide", item.order) && (
        <Button className="mt-3" onClick={() => done(chooseOption(persona, item.order.id, was.option), `${OPTION_TITLES[was.option]} approved`)}>
          Approve the suggestion
        </Button>
      )}
      {stale ? (
        <p role="alert" className="mt-3 border-l-2 pl-3 text-[13px]" style={{ borderColor: color("warn"), color: color("warn") }}>
          {item.options.needed ? "Inputs changed, review. The figures or dates behind this decision are no longer the same." : "No longer needed: the order is now projected to make the booked vessel."}
        </p>
      ) : (
        approved && <EmailDraft key={decision.id + String(buyerAgreed(state.rows, item.order.id, was.option))} item={item} decisionId={decision.id} />
      )}
    </section>
  );
}

const buyerAgreed = (rows: Parameters<typeof decisionOf>[0], orderId: string, option: string) => {
  const kind = option === "split" ? "buyer_agrees_split" : "buyer_agrees_later";
  return current(rows.conditions.filter((c) => c.orderId === orderId)).some((c) => c.kind === kind && c.state === "confirmed");
};

function EmailDraft({ item, decisionId }: { item: Item; decisionId: string }) {
  const { state, persona, done } = useWorld();
  const [copied, setCopied] = useState(false);
  const inputs = (decisionOf(state.rows, item.order.id)!.effect as DecisionEffect).inputs;
  const email = draftEmail({ order: item.order, buyer: item.buyer, sender: nameOf(state.rows, item.order.merchandiserId), option: inputs.option, departures: inputs.departures, buyerAgreed: buyerAgreed(state.rows, item.order.id, inputs.option) });
  const text = emailText(email);
  const sent = emailOf(state.rows, decisionId);
  const current_ = sent?.body === text;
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
        <span className="mono !text-[11px] text-ivory/55">{current_ ? `Approved ${stamp(sent.decidedAt!)}` : "Draft, not approved"}</span>
      </div>
      <div className="space-y-3 p-4 text-[14px] leading-relaxed">
        <p className="font-medium">{email.subject}</p>
        <Part label="Template · a model may rewrite this part">{email.opening}</Part>
        <Part label="Written by code from the approved decision">
          {[...email.facts.map((f) => `• ${f}`), "", email.commitment].join("\n")}
        </Part>
        <p className="whitespace-pre-line text-ivory/85">{email.closing}</p>
      </div>
      <div className="flex flex-wrap gap-2 border-t hair-dark p-4">
        {!current_ && mine && <Button onClick={() => done(approveEmail(persona, item.order.id, text), "Email approved. Copy it into your mail client.")}>Approve this email</Button>}
        {current_ && (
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
