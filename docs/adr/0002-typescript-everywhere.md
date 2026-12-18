# TypeScript for the server, the web app and future apps

One language covers fetching, the API, the dashboard and a future React Native app, and the `Advisory`, `Product` and `Category` types are shared end to end instead of being copied between languages. The libraries needed are all available and small: built-in `fetch`, `fast-xml-parser` for RSS/Atom, `cheerio` for HTML, `zod` to check every response from a Source.

## Considered options

- **Python (FastAPI).** Slightly better for data work, but the project would need a second language once the UI and app arrive.
- **PHP (Laravel).** Fine for a website, but nothing carries over to a mobile app.
