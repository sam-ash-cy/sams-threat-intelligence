# API keys stay on the server, and the app runs without any

Keys for NVD, GitHub and Wordfence are read from environment variables by `apps/server` only, and never reach the website or a future native app. Wordfence's terms forbid sharing the key with anyone else, so a mobile app could never carry it anyway.

Each Source declares whether its key is optional or required:

- **NVD and GitHub:** optional. They work without a key, only more slowly.
- **Wordfence:** required, so it is skipped without one. WordPress plugin Products then rely on the CVE List: Wordfence files its CVEs there, and those records carry the plugin slug in their reference links (ADR-0005).

The whole app must run end to end with no keys set.

## Security

Keys are read by `loadEnv` and wrapped in `Secret`, which never prints its value. `.env` is gitignored and Gitleaks scans every push. Rotation steps are in ADR-0022.
