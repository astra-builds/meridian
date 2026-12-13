/* Real model answers for the demo's steps, written by `npm run ai:warm`. */
export const AI_CACHE: (typeof import("./schema.js").aiCalls.$inferInsert)[] = [
  {
    "id": "36d0543c-0aaf-4e43-8ef1-3a13be84ff36",
    "task": "explainOptions",
    "inputHash": "990acf97d4b731afc8cd8fb3821e3e96eadb1483d52225710f09a423955f4cab",
    "provider": "openai-compatible",
    "model": "nvidia/nemotron-3.5-super-vl:free",
    "status": "ok",
    "latencyMs": 1629,
    "output": {
      "overtime": "This option cannot help because the missing fabric arrives too late for the booked cut-off.",
      "air": "You gain speed by sending every piece by air. You give up the lower cost of sending pieces that could have travelled by sea.",
      "split": "You gain speed for only the pieces that miss the vessel. You give up simplicity because you need a letter of credit that allows partial shipment, packing that allows a split, and buyer agreement.",
      "next_vessel": "You gain no added freight cost. You give up timing because the whole order leaves later and the buyer may ask for a price reduction."
    },
    "createdAt": "2026-12-13T05:36:44.819Z"
  },
  {
    "id": "6739486e-eef2-4e22-9d76-182794e99cbf",
    "task": "explainOptions",
    "inputHash": "f3b0665c08043605cead7c6be847bd5596d98f8147cd6e274c18cb6a1c9ec700",
    "provider": "openai-compatible",
    "model": "nvidia/nemotron-3.5-super-vl:free",
    "status": "ok",
    "latencyMs": 1925,
    "output": {
      "overtime": "This option cannot help because the missing fabric arrives too late for the booked cut-off.",
      "air": "You gain speed for every piece, but you pay air freight on items that could have gone by sea.",
      "split": "You gain lower air freight costs by sending only late pieces by air, but you give up simplicity and need buyer approval.",
      "next_vessel": "You gain no added freight cost, but you give up the original shipment date and may face a buyer price reduction."
    },
    "createdAt": "2026-12-13T05:36:46.984Z"
  },
  {
    "id": "3599e9de-ff9e-4f7b-955f-d165c3dff2e1",
    "task": "draftBuyerEmail",
    "inputHash": "5daf39c3fb1ef63895756fb55bc5bf30c4dd8d799875874df865a232e8f06187",
    "provider": "openai-compatible",
    "model": "nvidia/nemotron-3.5-super-vl:free",
    "status": "ok",
    "latencyMs": 1010,
    "output": "Dear Northgate Apparel Team,\n\nWe hope you are doing well. We are writing regarding the utility jacket order.",
    "createdAt": "2026-12-13T05:36:48.106Z"
  }
];
