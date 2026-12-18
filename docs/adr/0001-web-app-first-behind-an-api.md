# Start as a web app behind our own API; native apps come later

Status: The runtime is now Bun, not Node (ADR-0019). The decision stands.

The dashboard starts as a website because it is the quickest thing to build, test and host, and it works on any device. Everything the page shows comes from our own HTTP API in `apps/server`, so a later mobile app (React Native/Expo) or desktop app (Tauri) can call the same API without porting any logic. The API uses Hono.

The server is a long-running Node process, both on your machine and when hosted on a VPS or container platform. It has to be, because it runs the scheduled Syncs (ADR-0008) and holds the database connection (ADR-0009). Serverless hosts such as Cloudflare Workers would need a separate scheduler and a hosted database, so they are not a target.

## Considered options

- **A single Next.js app.** Rejected: the background Syncs fit poorly with serverless hosting, and the API would be tied to one framework's routing.
- **Native app first.** Rejected: slower to build and test, and it would need a server for the Syncs anyway.

## Security

Only `apps/server` is exposed to the internet; it holds the keys and the database connection, and the website and future apps get nothing but API responses. The API's security headers, rate limits and payload limits are in ADR-0022.
