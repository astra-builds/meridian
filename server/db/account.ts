/* npm run account -- <username>: gives the first manager a new temporary
   password. For a deployment's first account, or when a manager is locked out. */
import { eq } from "drizzle-orm";
import { giveAccess } from "../auth/accounts.js";
import { personas } from "./schema.js";
import { setupDb } from "./setup.js";

const username = (process.argv[2] ?? "").trim().toLowerCase();
if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username)) throw new Error("Give a username: npm run account -- yourname");
const db = await setupDb();
const manager = await db.query.personas.findFirst({ where: eq(personas.role, "manager") });
if (!manager) throw new Error("There is no manager in the records.");
console.log(`Sign in as ${username} with ${await giveAccess(db, manager.id, username)}\nYou will be asked to choose your own password.`);
