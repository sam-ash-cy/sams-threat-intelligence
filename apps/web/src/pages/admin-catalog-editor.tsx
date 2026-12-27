import type { AdminCatalogPreviewResponse, AdminCatalogSaveResponse } from "@sti/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import {
  deleteCatalogEntry,
  previewCatalogFilters,
  readCatalogEntryYaml,
  saveCatalogEdit,
} from "../api/admin-catalog-requests.ts";
import { ApiRequestError } from "../api/read-api.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { controlBox } from "../ui/control-style.ts";
import { PageSection } from "../ui/page-section.tsx";
import { Select } from "../ui/select.tsx";
import { TextInput } from "../ui/text-input.tsx";
import { showToast } from "../ui/toast.tsx";
import type { CatalogDraft } from "./admin-suggestions.tsx";

type Kind = "products" | "categories";

// Starting points in the catalog files' shape (catalog/README.md); Save names what is missing.
const PRODUCT_TEMPLATE = `products:
  - name: "New product"
    slug: new-product
    vendor: vendor-slug
    categories: [Web Servers]
    description: "One plain sentence."
    website: https://example.com
    identifiers:
      - cpe: "cpe:2.3:a:vendor:product"
`;
const CATEGORY_TEMPLATE = `categories:
  - name: New category
    parents: [{ name: Software Intelligence & Applications }]
`;

/**
 * The Catalog editor: opens one Product (with its Identifiers) or
 * Category as catalog-file YAML, shows each filter's Advisory count as you
 * type, and saves through the `catalog:load` checks. Leave the
 * text blank and type a new entry to add one. Delete removes the entry named
 * by kind and slug; a Category with child Categories or Products is refused.
 * An accepted Suggestion's `draft` opens its Product, or a new one's YAML.
 * `onUnsavedChange` says whether the text differs from what was last opened or saved.
 */
/** The first `slug:` in an entry's YAML, or null. */
const slugIn = (yaml: string) => /^[\s-]*slug:\s*(\S+)/m.exec(yaml)?.[1] ?? null;

export function AdminCatalogEditor({
  csrfToken,
  draft,
  onUnsavedChange,
}: {
  csrfToken: string;
  draft?: CatalogDraft | undefined;
  onUnsavedChange?: (unsaved: boolean) => void;
}) {
  const client = useQueryClient();
  const [kind, setKind] = useState<Kind>("products");
  const [slug, setSlug] = useState(draft !== undefined && "slug" in draft ? draft.slug : "");
  const [yaml, setYaml] = useState(draft !== undefined && "yaml" in draft ? draft.yaml : "");
  const [kept, setKept] = useState(yaml);
  useEffect(() => onUnsavedChange?.(yaml !== kept), [yaml, kept, onUnsavedChange]);
  const [preview, setPreview] = useState<AdminCatalogPreviewResponse | null>(null);

  const open = useMutation({
    mutationFn: () => readCatalogEntryYaml(kind, slug.trim()),
    onSuccess: (text) => {
      setYaml(text);
      setKept(text);
    },
  });
  // An accepted Suggestion for a tracked Product opens it at once; the parent remounts per draft.
  const openDraft = draft !== undefined && "slug" in draft;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, on mount
  useEffect(() => {
    if (openDraft) open.mutate();
  }, []);
  // The text as it was before the last save, so Undo can save it back.
  const [beforeSave, setBeforeSave] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (text: string) => saveCatalogEdit(csrfToken, text),
    onSuccess: (answer, saved) => {
      if (answer.result !== "saved") {
        showToast("Not saved: see the problems under the editor.", "error");
        return;
      }
      showToast(`Saved ${[...answer.products, ...answer.categories].join(", ")}.`);
      // Undo saves the old text back, so only when the old text is the same entry.
      const sameEntry = slugIn(kept) !== null && slugIn(kept) === slugIn(saved);
      setBeforeSave(sameEntry && kept !== saved ? kept : null);
      setKept(saved);
    },
    onError: () => showToast("Could not save. Try again.", "error"),
    onSettled: () => void client.invalidateQueries({ queryKey: ["admin", "audit"] }),
  });
  const remove = useMutation({
    mutationFn: (entry: { kind: Kind; slug: string }) =>
      deleteCatalogEntry(csrfToken, entry.kind, entry.slug),
    onSuccess: (answer, entry) =>
      answer.result === "deleted"
        ? showToast(`Deleted ${entry.slug}.`)
        : showToast(`Could not delete ${entry.slug}.`, "error"),
    onError: () => showToast("Could not delete. Try again.", "error"),
    onSettled: () => void client.invalidateQueries({ queryKey: ["admin", "audit"] }),
  });
  const what = kind === "products" ? "Product" : "Category";
  const confirmDelete = () => {
    const entry = { kind, slug: slug.trim() };
    // The audit log keeps the deleted entry's YAML, to paste back if needed.
    if (entry.slug !== "" && window.confirm(`Delete ${what} "${entry.slug}"?`)) {
      remove.mutate(entry);
    }
  };

  useEffect(() => {
    if (!/\bfilter:/.test(yaml)) {
      setPreview(null);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      previewCatalogFilters(csrfToken, yaml).then(
        (answer) => current && setPreview(answer),
        () => current && setPreview(null),
      );
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [csrfToken, yaml]);

  /** Asks first when the box has text that would be lost. */
  const mayReplaceText = (by: string) =>
    yaml === kept || window.confirm(`Replace the unsaved text with ${by}?`);
  const submitOpen = (event: FormEvent) => {
    event.preventDefault();
    if (slug.trim() !== "" && mayReplaceText("the saved entry")) open.mutate();
  };

  return (
    <PageSection id="editor" title="Catalog editor">
      <p className="text-text-secondary">
        Open a product or category by its slug, change its YAML, and Save. Saving runs the same
        checks as <code className="font-mono">catalog:load</code>. To add one, start from the
        template.
      </p>
      <Card className="space-y-3">
        {draft !== undefined && (
          <div className="space-y-1">
            <span className="block font-medium">Accepted Suggestion</span>
            <p className="whitespace-pre-wrap break-words text-text-secondary">{draft.note}</p>
          </div>
        )}
        <form onSubmit={submitOpen} className="flex flex-wrap items-end gap-3" aria-label="Open">
          <label className="space-y-1">
            <span className="block font-medium">Kind</span>
            <Select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              <option value="products">Product</option>
              <option value="categories">Category</option>
            </Select>
          </label>
          <label className="min-w-48 flex-1 space-y-1">
            <span className="block font-medium">Slug</span>
            <TextInput value={slug} onChange={(e) => setSlug(e.target.value)} />
          </label>
          <Button type="submit" loading={open.isPending}>
            Open
          </Button>
          <Button
            onClick={() => {
              if (!mayReplaceText("the template")) return;
              setYaml(kind === "products" ? PRODUCT_TEMPLATE : CATEGORY_TEMPLATE);
            }}
          >
            New {what.toLowerCase()}
          </Button>
          <Button
            loading={remove.isPending}
            disabled={slug.trim() === ""}
            aria-label={`Delete this ${what}`}
            onClick={confirmDelete}
          >
            Delete
          </Button>
        </form>
        {remove.isError && (
          <p role="alert" className="text-text-secondary">
            {remove.error instanceof ApiRequestError && remove.error.status === 404
              ? `No ${what} has that slug.`
              : "Could not delete that entry."}
          </p>
        )}
        {remove.data?.result === "deleted" && (
          <p role="status" className="rounded-control border border-hairline p-3">
            Deleted {remove.variables?.slug}. The audit log keeps its YAML, to paste back and Save
            if you need it again.
          </p>
        )}
        {remove.data?.result === "invalid" && (
          <ul role="alert" className="list-disc pl-5 text-text-secondary">
            {remove.data.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        {open.isError && (
          <p role="alert" className="text-text-secondary">
            {open.error instanceof ApiRequestError && open.error.status === 404
              ? `No ${kind === "products" ? "Product" : "Category"} has that slug.`
              : "Could not open that entry."}
          </p>
        )}
        <label htmlFor="catalog-yaml" className="block font-medium">
          Catalog YAML
        </label>
        <textarea
          id="catalog-yaml"
          value={yaml}
          onChange={(e) => setYaml(e.target.value)}
          rows={16}
          spellCheck={false}
          className={`${controlBox} w-full py-2 font-mono`}
        />
        {preview?.result === "valid" &&
          preview.filters.map((f) => (
            <p key={f.slug} role="status" className="text-text-secondary">
              {f.slug}: {f.advisoryCount} Advisories match this filter.
            </p>
          ))}
        <Button
          loading={save.isPending}
          disabled={yaml.trim() === ""}
          onClick={() => save.mutate(yaml)}
        >
          Save
        </Button>
        {save.isError && (
          <p role="alert" className="font-medium">
            Could not save. Try again.
          </p>
        )}
        {save.data && <SaveResult result={save.data} />}
        {save.data?.result === "saved" && beforeSave !== null && (
          <Button
            loading={save.isPending}
            onClick={() => {
              if (!mayReplaceText("the text before this save")) return;
              setYaml(beforeSave);
              save.mutate(beforeSave);
            }}
          >
            Undo this save
          </Button>
        )}
      </Card>
    </PageSection>
  );
}

function SaveResult({ result }: { result: AdminCatalogSaveResponse }) {
  if (result.result === "invalid") {
    return (
      <div role="alert" className="space-y-1">
        <p className="font-medium">Not saved:</p>
        <ul className="list-disc pl-5 text-text-secondary">
          {result.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
    );
  }
  const saved = [...result.products, ...result.categories].join(", ");
  return (
    <p role="status" className="rounded-control border border-hairline p-3">
      Saved {saved}. It shows on the site now.
    </p>
  );
}
