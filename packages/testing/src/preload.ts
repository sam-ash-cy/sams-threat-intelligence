// Loaded before every test file through bunfig.toml (ADR-0021).
import { blockNetwork } from "./network.ts";

blockNetwork();
