/* Brings the tables up to date and touches no records. Run it before a deploy. */
import { setupDb } from "./setup.js";

await setupDb();
console.log("Tables are up to date.");
