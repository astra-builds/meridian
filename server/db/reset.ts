import { setupDb } from "./setup.js";

await setupDb({ reset: true, force: process.argv.includes("--delete-own-records") });
console.log("Demo data restored.");
