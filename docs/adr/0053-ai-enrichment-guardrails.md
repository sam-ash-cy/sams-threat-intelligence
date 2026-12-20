# AI may suggest, never decide: labelled, traceable and reviewed

Status: Accepted by the owner on 2026-12-20, and deferred. Nothing is built until the Category tree, enrichment, news and the Admin review queue exist (roadmap), and a later ADR picks a provider after checking cost, privacy, data retention and terms.

## Context

The brief asks for AI classification, entity extraction, summaries, duplicate detection and a daily digest. Feed text is untrusted and can carry prompt injection, and model output can be wrong about facts that matter for security.

## Decision

- **Allowed, low-authority uses:** file Bulletins into Categories, find Product, vendor and actor names in news, suggest links between records, draft summaries of permitted text, flag likely duplicate stories, draft a daily digest.
- **Never:** create an Advisory; set or change severity, CVSS, KEV or Exploited, exploit status, zero-day, attribution, affected or fixed versions; override anything a Source published; match Advisories to Products (ADR-0005 stays deterministic).
- **Stored apart from Source facts,** in `ai_suggestions (kind, target, output, model, prompt_version, input_record_ids, created_at, review)`, and always shown with an "AI" label.
- **Validated:** output must parse against a closed zod schema, and every Category, Product or profile it names must be an ID that exists. Anything else is dropped.
- **Reviewed:** attribution, links to Advisories, zero-day wording and digest text wait in the Admin queue (ADR-0051). Low-impact suggestions (a news item's Category) may show after validation, labelled.
- **CVE IDs are found with the existing Alias extraction** (ADR-0012); AI handles only what a pattern cannot.
- **Fails safe:** behind a feature switch; if the provider is down, nothing on the site depends on it.

## Considered options

- **Let AI write into Source facts.** Rejected: one wrong answer corrupts security data.
- **AI for matching.** Rejected: matching must stay reproducible and explainable.
- **No AI at all.** The safe baseline, and the site works fully without it.

## Security and privacy

The key stays on the server (ADR-0010). Source text is passed as data, never as instructions; the model gets no tools and no network. Output is plain text, never rendered as HTML. No Visitor data is sent to the provider.
