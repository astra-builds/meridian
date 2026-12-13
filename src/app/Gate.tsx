/* Nobody reaches the product without signing in. */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Mark } from "../components/Nav";
import { CCTheme, type CCMode } from "../components/panels";
import { Button, Field, Problem, inputClass } from "../ui/controls";
import { call, useSession } from "./api";
import Product from "./Product";

const queries = new QueryClient();
export default function Gate(props: { onExit: () => void }) {
  return (
    <QueryClientProvider client={queries}>
      <Door {...props} />
    </QueryClientProvider>
  );
}

function Door({ onExit }: { onExit: () => void }) {
  const session = useSession();
  const client = useQueryClient();
  /* Nothing the last person saw stays behind. */
  const changed = useCallback(async () => {
    client.removeQueries({ queryKey: ["state"] });
    client.removeQueries({ queryKey: ["accounts"] });
    await client.refetchQueries({ queryKey: ["session"] });
  }, [client]);
  const s = session.data;
  useEffect(() => {
    if (s && !s.signedIn) {
      try {
        sessionStorage.removeItem("meridian-persona");
      } catch {
        /* storage unavailable */
      }
      client.removeQueries({ queryKey: ["state"] });
      client.removeQueries({ queryKey: ["accounts"] });
    }
  }, [s, client]);
  if (!s)
    return (
      <Frame onExit={onExit} title={session.isError ? "No connection" : "One moment"}>
        {session.isError && (
          <>
            <Problem>{session.error.message}</Problem>
            <Button className="mt-4 w-full" onClick={() => session.refetch()}>
              Try again
            </Button>
          </>
        )}
      </Frame>
    );
  if (!s.signedIn) return <Frame onExit={onExit} title={s.firstRun ? "Create the first account" : "Sign in"}>{s.firstRun ? <FirstAccount done={changed} /> : <SignIn done={changed} />}</Frame>;
  if (s.mustChange)
    return (
      <Frame onExit={onExit} title={`Welcome, ${s.persona.name}`}>
        <p className="mb-4 text-[13px] text-ivory/70">Choose your own password to replace the temporary one.</p>
        <NewPassword username={s.username} temporary done={changed} />
      </Frame>
    );
  return <Product key={s.persona.id} session={s} changed={changed} onExit={onExit} />;
}

const theme = (): CCMode => {
  try {
    return localStorage.getItem("mcc-theme") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
};

function Frame({ title, children, onExit }: { title: string; children?: ReactNode; onExit: () => void }) {
  const [mode] = useState(theme);
  return (
    <CCTheme.Provider value={mode}>
      <div data-cc={mode} className="grain fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-ink px-4 py-[12vh] text-ivory">
        <div aria-hidden className="cc-atmosphere pointer-events-none fixed inset-0 z-0 opacity-70" />
        <main className="relative z-10 w-full max-w-[380px]">
          <div className="mb-6 flex items-center gap-2.5">
            <Mark />
            <span className="mono tracking-[0.28em]">Meridian</span>
          </div>
          <section className="cc-edge border hair-dark bg-coal p-6">
            <h1 className="display mb-5 text-[2rem] leading-none">{title}</h1>
            {children}
          </section>
          <button type="button" onClick={onExit} className="mono mt-4 !text-[11px] text-amber hover:text-ember">
            ← Back to the story
          </button>
        </main>
      </div>
    </CCTheme.Provider>
  );
}

/** Runs a form, showing its problem under the fields. */
function useForm(send: () => Promise<unknown>, done: () => Promise<void> | void) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return {
    problem,
    busy,
    submit: async (e: React.FormEvent) => {
      e.preventDefault();
      setBusy(true);
      setProblem(null);
      try {
        await send();
        await done();
      } catch (error) {
        setProblem((error as Error).message);
      } finally {
        setBusy(false);
      }
    },
  };
}

const text = (label: string, value: string, set: (v: string) => void, more: { type?: string; autoComplete: string; hint?: string; autoFocus?: boolean }) => (
  <Field label={label} hint={more.hint}>
    {(id) => <input id={id} type={more.type ?? "text"} autoComplete={more.autoComplete} autoFocus={more.autoFocus} autoCapitalize="none" spellCheck={false} required className={inputClass} value={value} onChange={(e) => set(e.target.value)} />}
  </Field>
);

function SignIn({ done }: { done: () => Promise<void> }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const form = useForm(() => call(null, "/sign-in", { username, password }), done);
  return (
    <form className="space-y-4" onSubmit={form.submit}>
      {text("Username", username, setUsername, { autoComplete: "username", autoFocus: true })}
      {text("Password", password, setPassword, { type: "password", autoComplete: "current-password" })}
      {form.problem && <Problem>{form.problem}</Problem>}
      <Button type="submit" className="w-full" disabled={form.busy}>
        {form.busy ? "Checking…" : "Sign in"}
      </Button>
      <p className="text-[12px] text-ivory/55">No account, or a forgotten password? Ask your manager.</p>
    </form>
  );
}

function FirstAccount({ done }: { done: () => Promise<void> }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const form = useForm(() => call(null, "/first-account", { username, password }), done);
  return (
    <form className="space-y-4" onSubmit={form.submit}>
      <p className="text-[13px] text-ivory/70">This is the manager. They give everyone else their access.</p>
      {text("Username", username, setUsername, { autoComplete: "username", autoFocus: true })}
      {text("Password", password, setPassword, { type: "password", autoComplete: "new-password", hint: "At least 10 characters." })}
      {form.problem && <Problem>{form.problem}</Problem>}
      <Button type="submit" className="w-full" disabled={form.busy}>
        Create the account
      </Button>
    </form>
  );
}

export function NewPassword({ username, temporary, done }: { username: string; temporary?: boolean; done: () => Promise<void> | void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const form = useForm(async () => {
    if (next !== again) throw new Error("The two new passwords are different.");
    await call(null, "/password", { current, next });
  }, done);
  return (
    <form className="space-y-4" onSubmit={form.submit}>
      {/* lets a password manager file it under the right name */}
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      {text(temporary ? "Temporary password" : "Current password", current, setCurrent, { type: "password", autoComplete: "current-password" })}
      {text("New password", next, setNext, { type: "password", autoComplete: "new-password", hint: "At least 10 characters." })}
      {text("New password again", again, setAgain, { type: "password", autoComplete: "new-password" })}
      {form.problem && <Problem>{form.problem}</Problem>}
      <Button type="submit" className="w-full" disabled={form.busy}>
        Save the new password
      </Button>
    </form>
  );
}
