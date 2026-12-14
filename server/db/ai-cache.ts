/* Real model answers for the demo's steps, written by `npm run ai:warm`. */
export const AI_CACHE: (typeof import("./schema.js").aiCalls.$inferInsert)[] = [
  {
    "id": "a3844412-e908-4913-9a66-9edcd7b734fc",
    "task": "readNote",
    "inputHash": "4defa256d9fb200f440411f413d8f5c88dde1041bd1f2aeef34fd581cc3e84d4",
    "provider": "openai-compatible",
    "model": "nvidia/nemotron-3.5-super-vl:free",
    "status": "ok",
    "latencyMs": 1146,
    "output": {
      "qty": null,
      "qtyWords": "remaining",
      "date": "2026-12-28",
      "dateWords": "next Monday"
    },
    "createdAt": "2026-12-14T05:15:06.779Z"
  },
  {
    "id": "bb179df0-371b-434f-aada-a825ddca4ad1",
    "task": "explainOptions",
    "inputHash": "3dce6d8ae20b685dc8200bd6ca689afe8131c11aeb4fa544f21e26e7120a58cd",
    "provider": "openai-compatible",
    "model": "nvidia/nemotron-3.5-super-vl:free",
    "status": "ok",
    "latencyMs": 1141,
    "output": {
      "overtime": "This option cannot help because the missing fabric arrives too late for the booked cut-off.",
      "air": "You gain speed by sending every piece by air. You give up the lower cost of sea freight for pieces that could have travelled that way.",
      "split": "You gain savings by sending only the missed pieces by air. You give up simplicity because the letter of credit, packing assortment and buyer must all allow a split.",
      "next_vessel": "You gain no added freight cost. You give up the original shipment date and may face a price reduction request from the buyer."
    },
    "createdAt": "2026-12-14T05:15:08.090Z"
  },
  {
    "id": "0d5e167b-aa4c-4a58-8554-176588f8c3ee",
    "task": "explainOptions",
    "inputHash": "8adeb25b531195c4d0e7118486ec87fabf70aa68e7614e61468216b205a9c987",
    "provider": "openai-compatible",
    "model": "nvidia/nemotron-3.5-super-vl:free",
    "status": "ok",
    "latencyMs": 1130,
    "output": {
      "overtime": "This option cannot help because the missing fabric arrives too late for the booked cut-off.",
      "air": "Everything reaches the buyer by air, but air freight is paid for pieces that could have travelled by sea.",
      "split": "Only the pieces that miss the vessel travel by air, but the buyer must agree to a split shipment.",
      "next_vessel": "No added freight is paid, but the whole order leaves later and the buyer may ask for a price reduction."
    },
    "createdAt": "2026-12-14T05:15:09.299Z"
  },
  {
    "id": "332afa65-be06-401e-8a6a-9d14a1fa9a9e",
    "task": "draftBuyerEmail",
    "inputHash": "5daf39c3fb1ef63895756fb55bc5bf30c4dd8d799875874df865a232e8f06187",
    "provider": "openai-compatible",
    "model": "nvidia/nemotron-3.5-super-vl:free",
    "status": "ok",
    "latencyMs": 754,
    "output": "Dear Northgate Apparel Team,\n\nWe are writing regarding your Utility jacket order and would like to discuss splitting the shipment.",
    "createdAt": "2026-12-14T05:15:10.095Z"
  }
];
