/* Passwords, sessions and the limits on guessing them. */
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, lt, ne, sql } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { accounts, personas, sessions, signInAttempts } from "../db/schema.js";
import type { Persona } from "../domain/permissions.js";

export const SESSION_DAYS = 7;
const DAY = 86_400_000;
const WINDOW = 15 * 60_000;
/* Per person from one address, per person from anywhere, per address. */
const LIMITS = { pair: 5, username: 20, ip: 30 };

/* ---------- passwords ---------- */
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const MAX_SCRYPT = 4;
let scryptActive = 0;
const scryptQueue: (() => void)[] = [];
const acquireScrypt = () =>
  scryptActive < MAX_SCRYPT
    ? Promise.resolve(void scryptActive++)
    : new Promise<void>((resolve) => scryptQueue.push(() => { scryptActive++; resolve(); }));
const releaseScrypt = () => {
  scryptActive--;
  scryptQueue.shift()?.();
};
const derive = async (password: string, salt: Buffer) => {
  await acquireScrypt();
  try {
    return await new Promise<Buffer>((resolve, reject) => scrypt(password.normalize("NFKC"), salt, 32, COST, (error, key) => (error ? reject(error) : resolve(key))));
  } finally {
    releaseScrypt();
  }
};

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}.${(await derive(password, salt)).toString("base64")}`;
}
async function matches(password: string, stored: string) {
  const [salt, key] = stored.split(".").map((part) => Buffer.from(part, "base64"));
  return timingSafeEqual(await derive(password, salt), key);
}
/* Checked when the username is unknown, so both answers take as long. */
let decoy: Promise<string> | undefined;

/* No letters that look alike when read out or written down. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const temporaryPassword = () => Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")).join("-");

/* ---------- sessions ---------- */
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function startSession(db: Db, personaId: string, now: number) {
  const token = randomBytes(32).toString("base64url");
  await db.batch([db.delete(sessions).where(lt(sessions.expiresAt, now)), db.insert(sessions).values({ tokenHash: digest(token), personaId, expiresAt: now + SESSION_DAYS * DAY })]);
  return token;
}
export const endSession = (db: Db, token: string) => db.delete(sessions).where(eq(sessions.tokenHash, digest(token)));

export type SignedIn = { persona: Persona; username: string; mustChange: boolean };
export async function sessionOf(db: Db, token: string | undefined, now: number): Promise<SignedIn | null> {
  if (!token) return null;
  const [row] = await db
    .select({ persona: personas, username: accounts.username, mustChange: accounts.mustChange })
    .from(sessions)
    .innerJoin(accounts, eq(accounts.personaId, sessions.personaId))
    .innerJoin(personas, eq(personas.id, sessions.personaId))
    .where(and(eq(sessions.tokenHash, digest(token)), gt(sessions.expiresAt, now), eq(accounts.disabled, false)));
  return row ?? null;
}

/* ---------- signing in ---------- */
export type SignIn = { ok: true; token: string } | { ok: false; status: 401 | 429; error: string };

export async function signIn(db: Db, { username, password, ip }: { username: string; password: string; ip: string }, now: number): Promise<SignIn> {
  const name = username.trim().toLowerCase();
  const id = crypto.randomUUID();
  /* Check existing attempts before inserting so rejected 429 retries do not extend lockouts or let one IP hit the global username cap. */
  const [, [count]] = await db.batch([
    db.delete(signInAttempts).where(lt(signInAttempts.at, now - DAY)),
    db
      .select({
        pair: sql<number>`count(*) filter (where ${signInAttempts.username} = ${name} and ${signInAttempts.ip} = ${ip})`,
        username: sql<number>`count(*) filter (where ${signInAttempts.username} = ${name})`,
        ip: sql<number>`count(*) filter (where ${signInAttempts.ip} = ${ip})`,
      })
      .from(signInAttempts)
      .where(gt(signInAttempts.at, now - WINDOW)),
  ]);
  if (count.pair >= LIMITS.pair || count.username >= LIMITS.username || count.ip >= LIMITS.ip) {
    return { ok: false, status: 429, error: "Too many attempts. Wait 15 minutes and try again." };
  }
  await db.insert(signInAttempts).values({ id, username: name, ip, at: now });

  const [account] = await db.select().from(accounts).where(eq(accounts.username, name));
  const right = await matches(password, account?.passwordHash ?? (await (decoy ??= hashPassword("decoy"))));
  if (!account || !right || account.disabled) return { ok: false, status: 401, error: "That username and password do not match." };
  await db.delete(signInAttempts).where(and(eq(signInAttempts.username, name), eq(signInAttempts.ip, ip)));
  return { ok: true, token: await startSession(db, account.personaId, now) };
}

/* ---------- looking after accounts ---------- */
export const hasAccounts = async (db: Db) => !!(await db.query.accounts.findFirst());

/** Gives a person an account, or a new temporary password, and signs them out everywhere. */
export async function giveAccess(db: Db, personaId: string, username: string) {
  const password = temporaryPassword();
  const row = { personaId, username, passwordHash: await hashPassword(password), mustChange: true, disabled: false };
  await db.batch([db.insert(accounts).values(row).onConflictDoUpdate({ target: accounts.personaId, set: row }), db.delete(sessions).where(eq(sessions.personaId, personaId)), db.delete(signInAttempts).where(eq(signInAttempts.username, username))]);
  return password;
}
export const takeAccess = (db: Db, personaId: string) => db.batch([db.update(accounts).set({ disabled: true }).where(eq(accounts.personaId, personaId)), db.delete(sessions).where(eq(sessions.personaId, personaId))]);

export type PasswordChangeError = { status: 400 | 429; error: string };

export async function changePassword(
  db: Db,
  { persona, username }: SignedIn,
  token: string,
  currentPassword: string,
  next: string,
  { ip, now }: { ip: string; now: number },
): Promise<PasswordChangeError | null> {
  const pwKey = `pw:${username}`;
  const [, [count]] = await db.batch([
    db.delete(signInAttempts).where(lt(signInAttempts.at, now - DAY)),
    db
      .select({
        pair: sql<number>`count(*) filter (where ${signInAttempts.username} = ${pwKey} and ${signInAttempts.ip} = ${ip})`,
        username: sql<number>`count(*) filter (where ${signInAttempts.username} = ${pwKey})`,
        ip: sql<number>`count(*) filter (where ${signInAttempts.ip} = ${ip})`,
      })
      .from(signInAttempts)
      .where(gt(signInAttempts.at, now - WINDOW)),
  ]);
  if (count.pair >= LIMITS.pair || count.username >= 10 || count.ip >= LIMITS.ip) {
    return { status: 429, error: "Too many attempts. Wait 15 minutes and try again." };
  }
  const [account] = await db.select().from(accounts).where(eq(accounts.personaId, persona.id));
  if (!account || !(await matches(currentPassword, account.passwordHash))) {
    await db.insert(signInAttempts).values({ id: crypto.randomUUID(), username: pwKey, ip, at: now });
    return { status: 400, error: "The current password is not right." };
  }
  if (next === currentPassword || next.toLowerCase() === account.username) return { status: 400, error: "Choose a password that is new and is not your username." };
  await db.batch([
    db.update(accounts).set({ passwordHash: await hashPassword(next), mustChange: false }).where(eq(accounts.personaId, persona.id)),
    /* Anyone else signed in as this person is signed out. */
    db.delete(sessions).where(and(eq(sessions.personaId, persona.id), ne(sessions.tokenHash, digest(token)))),
    db.delete(signInAttempts).where(and(eq(signInAttempts.username, pwKey), eq(signInAttempts.ip, ip))),
  ]);
  return null;
}
