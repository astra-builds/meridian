/* Talking to the API. The server is the only store: windows poll it every few
   seconds, and after a write the data is fetched again, never guessed. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AiMode, AiSource, Command } from "../../shared/commands.js";
import type { OptionId } from "../../server/domain/options.js";
import type { Rows } from "../../server/domain/rows.js";

export type Snapshot = { version: string; today: string; minutes: number; own: boolean; ai: { mode: AiMode; configured: boolean }; rows: Rows };

/* A public deployment can lock reset behind a key: open /app?demoKey=… once. */
const demoKey = () => {
  try {
    const given = new URLSearchParams(window.location.search).get("demoKey");
    if (given) localStorage.setItem("meridian-demo-key", given);
    return given ?? localStorage.getItem("meridian-demo-key") ?? "";
  } catch {
    return "";
  }
};

export async function call<T>(persona: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "x-persona": persona, "x-demo-key": demoKey(), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Cannot reach the server. Nothing was saved.");
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error ?? "The server did not answer properly.");
  return data;
}

export function useSnapshot(persona: string) {
  const client = useQueryClient();
  return useQuery({
    queryKey: ["state", persona],
    queryFn: async () => {
      const last = client.getQueryData<Snapshot>(["state", persona]);
      const next = await call<Snapshot | { unchanged: true }>(persona, `/state${last ? `?since=${encodeURIComponent(last.version)}` : ""}`);
      return "unchanged" in next ? last! : next;
    },
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    retry: 1,
  });
}

export const sendCommand = (persona: string, command: Command) => call<{ ok: true }>(persona, "/commands", command);
export const askExplanations = (persona: string, po: string) => call<Record<OptionId, { text: string; source: AiSource }>>(persona, "/ai/explain", { po });
export const askOpening = (persona: string, po: string) => call<{ opening: string; source: AiSource }>(persona, "/ai/draft", { po });
export const SOURCE_LABEL: Record<AiSource, string> = { model: "Written by a model", cache: "Model text, cached", fallback: "Template" };
