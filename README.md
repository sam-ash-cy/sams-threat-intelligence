# Sam's Threat Intelligence

A lightweight, modular threat intelligence dashboard. It pulls the newest vulnerability information for the technologies you care about (PHP, WordPress and thousands more) from public APIs and feeds, and shows it grouped by category.

Status: design phase. No application code yet.

## Where to start

- [`CONTEXT.md`](CONTEXT.md): the words this project uses, and what each one means.
- [`docs/adr/`](docs/adr/): the architecture decisions and the reasons for them.

## Layout

```
apps/server      HTTP API and scheduled sync worker (TypeScript, Hono)
apps/web         Dashboard UI (React + Vite)
packages/core    Domain model, source adapters, matching, storage; no web framework
catalog          YAML seed files for Categories and Products
docs/adr         Architecture decision records
```

## Requirements

Node 22 or later. npm workspaces, no other tooling.
