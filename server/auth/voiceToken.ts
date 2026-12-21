/* Short-lived read-only HMAC bearer token for the local voice sidecar.
   Verified against the active session row so sign-out or revocation stops it at once. */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const VOICE_TOKEN_TTL_MS = 15 * 60_000;

export type VoiceTokenPayload = {
  sid: string;
  accountId: string;
  personaId: string;
  exp: number;
};

let fallbackSecret: string | undefined;

/** Returns VOICE_TOKEN_SECRET, or an ephemeral secret outside production. */
export function voiceTokenSecret(env = process.env): string | null {
  if (env.VOICE_TOKEN_SECRET) return env.VOICE_TOKEN_SECRET;
  if (env.NODE_ENV === "production") return null;
  return (fallbackSecret ??= randomBytes(32).toString("hex"));
}

const sign = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest("base64url");

export function mintVoiceToken(payload: VoiceTokenPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

export function verifyVoiceToken(token: string, secret: string, now: number): VoiceTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, mac] = parts;
  if (!body || !mac) return null;
  const expected = Buffer.from(sign(body, secret), "utf8");
  const actual = Buffer.from(mac, "utf8");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<VoiceTokenPayload>;
    if (
      typeof parsed.sid !== "string" ||
      typeof parsed.accountId !== "string" ||
      typeof parsed.personaId !== "string" ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= now
    ) {
      return null;
    }
    return { sid: parsed.sid, accountId: parsed.accountId, personaId: parsed.personaId, exp: parsed.exp };
  } catch {
    return null;
  }
}
