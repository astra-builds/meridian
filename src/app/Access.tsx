/* Who can sign in. A temporary password is shown once, to pass on in person. */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Panel } from "../components/panels";
import { Button, Field, inputClass } from "../ui/controls";
import { call } from "./api";
import { useWorld } from "./world";

type Row = { personaId: string; username: string; mustChange: boolean; disabled: boolean };

export default function Access({ accountId }: { accountId: string }) {
  const { state, warn } = useWorld();
  const client = useQueryClient();
  const accounts = useQuery({ queryKey: ["accounts"], queryFn: () => call<Row[]>(null, "/accounts") });
  const [given, setGiven] = useState<{ name: string; username: string; password: string } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);

  const act = async (body: object) => {
    setBusy(true);
    try {
      return await call<{ password?: string }>(null, "/accounts", body);
    } catch (error) {
      warn((error as Error).message);
      return null;
    } finally {
      await client.invalidateQueries({ queryKey: ["accounts"] });
      setBusy(false);
    }
  };
  const give = async (id: string, name: string, as: string) => {
    const result = await act({ do: "give", personaId: id, username: as });
    if (!result?.password) return;
    setGiven({ name, username: as.trim().toLowerCase(), password: result.password });
    setAsking(null);
  };
  const small = "mono !text-[10.5px] text-ivory/55 underline-offset-4 hover:text-amber hover:underline disabled:opacity-40";

  return (
    <Panel title="Sign-in" kicker="Who can open Meridian">
      {given && (
        <div role="status" className="mb-4 border border-amber bg-amber/10 p-4 text-[13px] leading-relaxed">
          <p>
            {given.name} signs in as <b className="font-mono font-medium">{given.username}</b> with the temporary password
          </p>
          <p data-testid="temporary-password" className="my-2 select-all font-mono text-[18px]">{given.password}</p>
          <p className="text-ivory/70">Pass it on in person. It is shown only now, and they choose their own at first sign-in.</p>
          <button type="button" onClick={() => setGiven(null)} className={`${small} mt-2`}>
            Done
          </button>
        </div>
      )}
      {accounts.isError && <p className="text-[13px] text-ivory/70">{accounts.error.message}</p>}
      <ul>
        {accounts.data &&
          state.rows.personas.map((p) => {
            const a = accounts.data.find((x) => x.personaId === p.id);
            const active = a && !a.disabled;
            const mine = p.id === accountId;
            return (
              <li key={p.id} className="border-b hair-dark py-2 text-[13px]">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate">
                    {p.name}
                    <span className="text-ivory/55"> · {active ? `${a.username}${a.mustChange ? ", has not signed in yet" : ""}` : a ? "access taken away" : "no access"}</span>
                  </span>
                  <span className="flex shrink-0 gap-3">
                    {mine ? (
                      <span className="mono !text-[10.5px] text-ivory/45">You</span>
                    ) : active ? (
                      <>
                        <button type="button" disabled={busy} aria-label={`New password for ${p.name}`} onClick={() => give(p.id, p.name, a.username)} className={small}>
                          New password
                        </button>
                        <button type="button" disabled={busy} aria-label={`Take away access from ${p.name}`} onClick={() => act({ do: "take", personaId: p.id })} className={small}>
                          Take away
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Give access to ${p.name}`}
                        onClick={() => {
                          setAsking(p.id);
                          setUsername(a?.username ?? p.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "."));
                        }}
                        className={small}
                      >
                        Give access
                      </button>
                    )}
                  </span>
                </div>
                {asking === p.id && (
                  <form
                    className="mt-2 flex items-end gap-2 pb-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      give(p.id, p.name, username);
                    }}
                  >
                    <div className="flex-1">
                      <Field label="Username">{(id) => <input id={id} autoFocus autoCapitalize="none" className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} />}</Field>
                    </div>
                    <Button type="submit" look="outline" disabled={busy || !username.trim()}>
                      Create
                    </Button>
                    <Button look="quiet" onClick={() => setAsking(null)}>
                      Cancel
                    </Button>
                  </form>
                )}
              </li>
            );
          })}
      </ul>
    </Panel>
  );
}
