import { setupDb } from "./setup.js";

await setupDb({ reset: true });
console.log("Demo data restored.");
