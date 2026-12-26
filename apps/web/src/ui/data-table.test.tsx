import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { DataTable } from "./data-table.tsx";

keepDomForThisFile();

test("a row's own classes, such as its focus ring, are kept beside the hairline", () => {
  const view = render(
    <DataTable
      caption="Things"
      columns={[{ label: "Name", cell: (r: { id: string }) => r.id }]}
      rows={[{ id: "a" }]}
      rowKey={(r) => r.id}
      rowProps={() => ({ tabIndex: 0, className: "focus-visible:outline-2" })}
    />,
  );
  const row = view.getByRole("row", { name: "a" });
  expect(row.className).toContain("border-t");
  expect(row.className).toContain("focus-visible:outline-2");
  view.unmount();
});
