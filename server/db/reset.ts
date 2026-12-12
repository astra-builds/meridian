import { setupDb } from "./setup";

await setupDb({ reset: true });
console.log("Demo data restored.");
