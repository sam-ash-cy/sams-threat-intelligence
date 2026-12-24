import {
  FIXED_PAGE_TITLES,
  MAX_SUGGESTION_DETAILS,
  SUGGESTION_KINDS,
  type SuggestionKind,
  suggestionRequestSchema,
} from "@sti/core";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { isRateLimited, rateLimitedMessage } from "../api/read-api.ts";
import { sendSuggestion } from "../api/suggestion-requests.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { controlBox } from "../ui/control-style.ts";
import { PageHeader } from "../ui/page-header.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { Select } from "../ui/select.tsx";
import { TextInput } from "../ui/text-input.tsx";

const KIND_LABELS: Record<SuggestionKind, string> = {
  product: "A new Product to track",
  identifier: "An Identifier for a tracked Product",
  feed: "A feed for a tracked Product",
  correction: "A correction to a tracked Product",
};

const EMPTY = { kind: "product" as SuggestionKind, productName: "", productSlug: "", details: "" };

/**
 * `/suggest` (ADR-0015, ADR-0016, ADR-0067): anyone can suggest a Product, or
 * an Identifier, feed or correction for a tracked one. It goes to the Admin's
 * review queue. Asks for nothing personal. The hidden `website` field is the
 * spam trap: people never see it, bots fill it.
 */
export function SuggestPage() {
  usePageTitle(FIXED_PAGE_TITLES["/suggest"]);
  const [form, setForm] = useState(EMPTY);
  const [trap, setTrap] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: sendSuggestion,
    onSuccess: (answer) => answer.result === "received" && setForm(EMPTY),
  });
  const forTracked = form.kind !== "product";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = {
      kind: form.kind,
      productName: form.productName,
      details: form.details,
      website: trap,
      ...(forTracked ? { productSlug: form.productSlug.trim() } : {}),
    };
    if (!suggestionRequestSchema.safeParse(body).success) {
      setProblem(
        forTracked
          ? "Give the Product's name and its slug, the last part of its page address."
          : "Give the Product's name, up to 100 characters.",
      );
      return;
    }
    setProblem(null);
    send.mutate(body);
  };

  const failure = send.error
    ? isRateLimited(send.error)
      ? rateLimitedMessage(send.error)
      : "Could not send the Suggestion. Check the fields and try again."
    : null;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHeader title="Suggest a product">
        <p className="text-text-secondary">
          Tell us what to track, or what to fix. The Admin reviews every Suggestion before anything
          changes. We ask for nothing about you.
        </p>
      </PageHeader>
      <Card as="form" onSubmit={submit} className="space-y-3" aria-label="Suggest a product">
        <label className="block space-y-1">
          <span className="block font-medium">What are you suggesting?</span>
          <Select
            value={form.kind}
            onChange={(e) => setForm({ ...form, kind: e.target.value as SuggestionKind })}
          >
            {SUGGESTION_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </Select>
        </label>
        <label className="block space-y-1">
          <span className="block font-medium">Product name</span>
          <TextInput
            required
            maxLength={100}
            value={form.productName}
            onChange={(e) => setForm({ ...form, productName: e.target.value })}
          />
        </label>
        {forTracked && (
          <label className="block space-y-1">
            <span className="block font-medium">Product slug</span>
            <span className="block text-text-secondary text-xs">
              The last part of its page address, such as nginx in /products/nginx.
            </span>
            <TextInput
              required
              maxLength={200}
              value={form.productSlug}
              onChange={(e) => setForm({ ...form, productSlug: e.target.value })}
            />
          </label>
        )}
        <label htmlFor="suggestion-details" className="block font-medium">
          Details (optional)
        </label>
        <textarea
          id="suggestion-details"
          value={form.details}
          maxLength={MAX_SUGGESTION_DETAILS}
          rows={5}
          placeholder="Its website, a CPE or package name, a feed address, or what is wrong."
          onChange={(e) => setForm({ ...form, details: e.target.value })}
          className={`${controlBox} w-full py-2`}
        />
        {/* The spam trap: hidden from people and screen readers, so only a bot fills it. */}
        <div aria-hidden="true" className="hidden">
          <label>
            Website
            <input
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={trap}
              onChange={(e) => setTrap(e.target.value)}
            />
          </label>
        </div>
        {(problem ?? failure) && (
          <p role="alert" className="text-text-secondary">
            {problem ?? failure}
          </p>
        )}
        {send.data?.result === "received" && (
          <p role="status" className="text-text-secondary">
            Thank you. The Admin will review your Suggestion.
          </p>
        )}
        {send.data?.result === "already-tracked" && (
          <p role="status" className="text-text-secondary">
            That Product is already tracked:{" "}
            <Link
              to="/products/$slug"
              params={{ slug: send.data.productSlug }}
              className="text-accent"
            >
              see its page
            </Link>
            .
          </p>
        )}
        <Button type="submit" loading={send.isPending}>
          Send Suggestion
        </Button>
      </Card>
    </div>
  );
}
