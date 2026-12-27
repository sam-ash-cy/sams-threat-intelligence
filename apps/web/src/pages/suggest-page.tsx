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
import { Button, buttonClass } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { CardSection } from "../ui/card-section.tsx";
import { ChoiceGroup, SegmentedControl } from "../ui/choice-group.tsx";
import { FormField, FormProblem } from "../ui/form-field.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { ProductLink } from "../ui/record-links.tsx";
import { Select } from "../ui/select.tsx";
import { SiteSearchForm } from "../ui/site-search-form.tsx";
import { TextArea, TextInput } from "../ui/text-input.tsx";
import { showToast } from "../ui/toast.tsx";

const FIX_LABELS: Record<Exclude<SuggestionKind, "product">, string> = {
  correction: "Something is wrong",
  identifier: "A missing Identifier, such as a CPE or package",
  feed: "A missing feed",
};
const FIX_KINDS = SUGGESTION_KINDS.filter((k) => k !== "product");

const EMPTY = { kind: "product" as SuggestionKind, productName: "", productSlug: "", details: "" };

/**
 * `/suggest`: anyone can suggest a Product, or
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
    onSuccess: (answer) => {
      if (answer.result !== "received") return;
      setForm(EMPTY);
      showToast("Suggestion sent. Thank you.");
    },
    onError: () => showToast("Could not send your suggestion. Try again.", "error"),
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
    <>
      <PageHero
        crumbs={[{ label: "Home", link: { to: "/" } }, { label: "Suggest a product" }]}
        eyebrow="Suggest a product"
        title="Missing something, or wrong?"
        art={<HeroArt glyph="bubble" />}
        description={
          <p>
            Tell us what to track, or what to fix. We check every suggestion before anything
            changes. No account is needed, and we ask for nothing about you.
          </p>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card as="form" onSubmit={submit} className="space-y-4" aria-label="Suggest a product">
          <ChoiceGroup name="What are you suggesting?">
            <SegmentedControl
              value={forTracked ? "fix" : "add"}
              options={[
                { value: "add", label: "Add a new product" },
                { value: "fix", label: "Fix an existing one" },
              ]}
              onChange={(mode) =>
                setForm({ ...form, kind: mode === "add" ? "product" : "correction" })
              }
            />
          </ChoiceGroup>
          {forTracked && (
            <FormField label="What needs fixing?">
              <Select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as SuggestionKind })}
              >
                {FIX_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {FIX_LABELS[k]}
                  </option>
                ))}
              </Select>
            </FormField>
          )}
          <FormField label="Product name">
            <TextInput
              required
              maxLength={100}
              value={form.productName}
              onChange={(e) => setForm({ ...form, productName: e.target.value })}
            />
          </FormField>
          {forTracked && (
            <FormField
              label="Product slug"
              hint="The last part of its page address, such as nginx in /products/nginx."
            >
              <TextInput
                required
                maxLength={200}
                value={form.productSlug}
                onChange={(e) => setForm({ ...form, productSlug: e.target.value })}
              />
            </FormField>
          )}
          <FormField label="Details (optional)">
            <TextArea
              value={form.details}
              maxLength={MAX_SUGGESTION_DETAILS}
              rows={5}
              placeholder="Its website, a CPE or package name, a feed address, or what is wrong."
              onChange={(e) => setForm({ ...form, details: e.target.value })}
            />
          </FormField>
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
          <FormProblem>{problem ?? failure}</FormProblem>
          {send.data?.result === "received" && (
            <p role="status" className="text-text-secondary">
              Thank you. We will review your suggestion.
            </p>
          )}
          {send.data?.result === "already-tracked" && (
            <p role="status" className="text-text-secondary">
              That Product is already tracked:{" "}
              <ProductLink slug={send.data.productSlug} look="inline">
                see its page
              </ProductLink>
              .
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" variant="green" loading={send.isPending}>
              Send suggestion
            </Button>
            <Link to="/" className={buttonClass("quiet")}>
              Cancel
            </Link>
          </div>
        </Card>
        <aside className="space-y-4">
          <CardSection title="Check first" className="space-y-3">
            <p className="text-text-secondary">It may already be tracked under another name.</p>
            <SiteSearchForm />
          </CardSection>
          <CardSection title="What happens next" className="space-y-3">
            <ol className="list-decimal space-y-1 pl-5 text-text-secondary">
              <li>We read your suggestion.</li>
              <li>We check it against the data sources.</li>
              <li>If it is right, the product or fix appears on the site.</li>
            </ol>
          </CardSection>
        </aside>
      </div>
    </>
  );
}
