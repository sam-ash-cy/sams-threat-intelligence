import type { AdminCatalogPreviewResponse, AdminCatalogSaveResponse } from "@sti/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import {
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

type Kind = "products" | "categories";

/**
 * The Catalog editor (ADR-0051): opens one Product (with its Identifiers) or
 * Category as catalog-file YAML, shows each filter's Advisory count as you
 * type (ADR-0041), and saves through the `catalog:load` checks. Leave the
 * text blank and type a new entry to add one.
 */
export function AdminCatalogEditor({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const [kind, setKind] = useState<Kind>("products");
  const [slug, setSlug] = useState("");
  const [yaml, setYaml] = useState("");
  const [preview, setPreview] = useState<AdminCatalogPreviewResponse | null>(null);

  const open = useMutation({
    mutationFn: () => readCatalogEntryYaml(kind, slug.trim()),
    onSuccess: (text) => setYaml(text),
  });
  const save = useMutation({
    mutationFn: () => saveCatalogEdit(csrfToken, yaml),
    onSettled: () => void client.invalidateQueries({ queryKey: ["admin", "audit"] }),
  });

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

  const submitOpen = (event: FormEvent) => {
    event.preventDefault();
    if (slug.trim() !== "") open.mutate();
  };

  return (
    <PageSection title="Catalog editor">
      <Card className="space-y-3">
        <form onSubmit={submitOpen} className="flex flex-wrap items-end gap-3" aria-label="Open">
          <label className="space-y-1">
            <span className="block font-medium">Kind</span>
            <Select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              <option value="products">Product</option>
              <option value="categories">Category</option>
            </Select>
          </label>
          <label className="min-w-0 flex-1 space-y-1">
            <span className="block font-medium">Slug</span>
            <TextInput value={slug} onChange={(e) => setSlug(e.target.value)} />
          </label>
          <Button type="submit" loading={open.isPending}>
            Open
          </Button>
        </form>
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
          onClick={() => save.mutate()}
        >
          Save
        </Button>
        {save.isError && (
          <p role="alert" className="text-text-secondary">
            Could not save. Try again.
          </p>
        )}
        {save.data && <SaveResult result={save.data} />}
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
    <p role="status" className="text-text-secondary">
      Saved {saved}.
    </p>
  );
}
