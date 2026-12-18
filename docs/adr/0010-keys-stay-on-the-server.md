# API keys stay on the server, and the app runs without any

Keys for NVD, GitHub and Wordfence are read from environment variables by `apps/server` only, and never reach the web app or a future native app. Wordfence's terms forbid sharing the key with anyone else, so a mobile app could never carry it anyway.

Each Source declares whether its key is optional or required. NVD and GitHub work without a key, only more slowly. Wordfence is skipped without a key, and WordPress plugin Products then rely on NVD, where Wordfence also publishes its CVEs. The whole app must run end to end with no keys set.
