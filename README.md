# Sam's Threat Intelligence

A lightweight, modular threat intelligence dashboard. It pulls the newest vulnerability information for the technologies you care about (PHP, WordPress and thousands more) from public APIs and feeds, and shows it grouped by category.

Status: design phase. No application code yet.

## Where to start

- [`CONTEXT.md`](CONTEXT.md): the words this project uses, and what each one means.
- [`docs/adr/`](docs/adr/): the architecture decisions and the reasons for them.

## Layout

```
apps/server      HTTP API and scheduled sync worker (TypeScript, Hono)
apps/web         Website (React + Vite), see ADR-0016
packages/core    Domain model, source adapters, matching, storage; no web framework
catalog          YAML seed files for Categories and Products
docs/adr         Architecture decision records
```

## Roadmap

1. **Testing phase:** just the Admin, locally, with the handful of Products in `catalog/starter.yaml`. Sources are queried per Product, and the dashboard works end to end. ADRs 0001 to 0014.
2. **Public MVP:** the website opens to everyone, with no accounts. The Admin curates one shared Catalog, and Visitors can Follow and Suggest Products. ADRs 0015 and 0016.
3. **Scale phase, done last:** thousands of Products, with the Catalog moved into the database and Sources synced in bulk and matched locally. ADRs 0017 and 0018.

## Requirements

Node 22 or later. npm workspaces, no other tooling.
