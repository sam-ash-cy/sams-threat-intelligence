import { useNavigate } from "@tanstack/react-router";
import { ChoiceGroup, SegmentedControl } from "./choice-group.tsx";
import { withPage } from "./pagination.tsx";

/**
 * One choice of a few that narrows the page's list. It lives in the URL as `field`, so a
 * link and Back keep it; `none`, the choice that narrows nothing, leaves the field out. A new choice
 * goes back to the list's first page.
 */
export function UrlChoice<V extends string>({
  name,
  field,
  value,
  none,
  options,
  hideName = false,
  wide = false,
  className = "",
  replace = false,
}: {
  name: string;
  field: string;
  value: V | undefined;
  none: V;
  options: { value: V; label: string; name?: string }[];
  hideName?: boolean;
  /** Many or long choices: they keep their width and scroll sideways on a phone. */
  wide?: boolean;
  className?: string;
  /** Leave the old choice out of the browser's history. */
  replace?: boolean;
}) {
  const navigate = useNavigate();
  const choices = (
    <SegmentedControl
      value={value ?? none}
      options={options}
      onChange={(next) =>
        navigate({
          to: ".",
          search: (prev: Record<string, unknown>) =>
            withPage("page", 1)({ ...prev, [field]: next === none ? undefined : next }),
          replace,
        })
      }
    />
  );
  return (
    <ChoiceGroup
      name={name}
      hideName={hideName}
      className={`${wide ? "overflow-x-auto" : ""} ${className}`.trim()}
    >
      {wide ? <div className="min-w-max">{choices}</div> : choices}
    </ChoiceGroup>
  );
}
