/* Real model answers for the demo's steps, written by `npm run ai:warm`. */
export const AI_CACHE: (typeof import("./schema.js").aiCalls.$inferInsert)[] = [
  {
    "id": "6496cc02-7e7a-4705-9081-75fb7220f697",
    "task": "explainOptions",
    "inputHash": "3dce6d8ae20b685dc8200bd6ca689afe8131c11aeb4fa544f21e26e7120a58cd",
    "provider": "openai-compatible",
    "model": "nvidia/nemotron-3.5-super-vl:free",
    "status": "ok",
    "latencyMs": 1527,
    "output": {
      "overtime": "This option cannot help because the missing fabric arrives too late for the booked cut-off.",
      "air": "You gain speed by sending every piece by air, but you give up the lower cost of sea freight for pieces that could have travelled that way.",
      "split": "You gain savings by sending only the missed pieces by air, but you give up simplicity and need several approvals before proceeding.",
      "next_vessel": "You gain no added freight cost, but you give up the original delivery date and may face a price reduction request."
    },
    "createdAt": "2026-12-14T04:56:34.021Z"
  },
  {
    "id": "5b761c68-9296-4cdc-a9a6-475c5c1ee3bc",
    "task": "explainOptions",
    "inputHash": "8adeb25b531195c4d0e7118486ec87fabf70aa68e7614e61468216b205a9c987",
    "provider": "openai-compatible",
    "model": "nvidia/nemotron-3.5-super-vl:free",
    "status": "ok",
    "latencyMs": 1207,
    "output": {
      "overtime": "This option cannot help because the missing fabric arrives too late for the booked cut-off.",
      "air": "You gain air freight for every piece. You give up the chance to send any pieces by sea and need buyer agreement to the later date.",
      "split": "You gain air freight only for the pieces that miss the vessel. You give up a single shipment and need buyer agreement to a split.",
      "next_vessel": "You gain no added freight cost. You give up an earlier shipment and may face a price reduction request from the buyer."
    },
    "createdAt": "2026-12-14T04:56:35.463Z"
  },
  {
    "id": "237a4aff-0c85-4bc7-ae36-1e912c640621",
    "task": "draftBuyerEmail",
    "inputHash": "5daf39c3fb1ef63895756fb55bc5bf30c4dd8d799875874df865a232e8f06187",
    "provider": "openai-compatible",
    "model": "nvidia/nemotron-3.5-super-vl:free",
    "status": "ok",
    "latencyMs": 694,
    "output": "Dear Northgate Apparel Team,\n\nWe hope you are doing well. We are writing regarding the utility jacket order.",
    "createdAt": "2026-12-14T04:56:36.209Z"
  }
];
