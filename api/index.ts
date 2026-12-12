/* Vercel entry. vercel.json sends every /api/* request here. The database is
   migrated and seeded from a developer machine (npm run db:remote), not on a
   cold start. */
import { openDb, remoteUrl } from "../server/db/client.js";
import { createApp } from "../server/index.js";

let app: ReturnType<typeof createApp> | undefined;

export default {
  fetch(request: Request) {
    if (!remoteUrl()) return Response.json({ error: "Database is not configured" }, { status: 503 });
    app ??= createApp(openDb());
    return app.fetch(request);
  },
};
