/* Talking to the API. The server is the only store: windows poll it every few
   seconds, and after a write the data is fetched again, never guessed. */
import type { NoteRead } from "../../server/domain/note.js";
import type { SlipRead } from "../../server/domain/slip.js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AiMode, AiSource, Command } from "../../shared/commands.js";
import type { OptionId } from "../../server/domain/options.js";
import type { Persona } from "../../server/domain/permissions.js";
import type { Rows } from "../../server/domain/rows.js";

export type Snapshot = { version: string; today: string; minutes: number; own: boolean; me: string; older: number; ai: { mode: AiMode; configured: boolean; slips: boolean }; rows: Rows };

export type Session = { signedIn: false; firstRun: boolean } | { signedIn: true; persona: Persona; username: string; mustChange: boolean; viewAs: boolean };

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** persona is who to look through; the server allows it only to a manager on the sample. */
export async function request(persona: string | null, path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...init, headers: { "x-meridian": "1", ...(persona ? { "x-persona": persona } : {}), ...init.headers } });
  } catch {
    throw new ApiError("Cannot reach the server. Nothing was saved.", 0);
  }
  if (response.ok) return response;
  const data = (await response.json().catch(() => null)) as { error?: string } | null;
  throw new ApiError(data?.error ?? "The server did not answer properly.", response.status);
}

export async function call<T>(persona: string | null, path: string, body?: unknown): Promise<T> {
  const response = await request(persona, path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return response.json() as Promise<T>;
}

export const useSession = () => useQuery({ queryKey: ["session"], queryFn: () => call<Session>(null, "/session"), retry: 1, staleTime: Infinity });

/** order is an older, shipped order to include: they are not loaded otherwise. */
export function useSnapshot(persona: string, order?: string) {
  const client = useQueryClient();
  const queryKey = ["state", persona, order ?? ""];
  return useQuery({
    queryKey,
    queryFn: async () => {
      const last = client.getQueryData<Snapshot>(queryKey);
      const query = new URLSearchParams({ ...(order ? { order } : {}), ...(last ? { since: last.version } : {}) });
      const next = await call<Snapshot | { unchanged: true }>(persona, `/state?${query}`);
      return "unchanged" in next ? last! : next;
    },
    /* Keep the screen while an older order is fetched, but never another person's. */
    placeholderData: (previous: Snapshot | undefined, query) => (query?.queryKey[1] === persona ? previous : undefined),
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    retry: (count, error) => count < 1 && (error as ApiError).status === 0,
  });
}

export const sendCommand = (persona: string, command: Command) => call<{ ok: true }>(persona, "/commands", command);
export const askExplanations = (persona: string, po: string) => call<Record<OptionId, { text: string; source: AiSource }>>(persona, "/ai/explain", { po });
export const askOpening = (persona: string, po: string) => call<{ opening: string; source: AiSource }>(persona, "/ai/draft", { po });
export const askNote = (persona: string, requirementId: string, note: string) => call<NoteRead & { source: AiSource }>(persona, "/ai/read-note", { requirementId, note });
export const askSlip = (persona: string, requirementId: string, image: string) => call<SlipRead & { source: AiSource }>(persona, "/ai/read-slip", { requirementId, image });
export const requestVoiceToken = (persona: string | null) =>
  call<{ token: string; expiresAt: number; persona: Persona; aiMode: AiMode }>(persona, "/voice/token", {});
export const SOURCE_LABEL: Record<AiSource, string> = { model: "Written by a model", cache: "Model text, cached", fallback: "Template" };
