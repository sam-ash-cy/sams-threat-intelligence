import "../test/register-dom.ts";
import { expect, mock, test } from "bun:test";
import { fireEvent, render } from "@testing-library/react";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { Badge } from "./badge.tsx";
import { Button } from "./button.tsx";
import { Card } from "./card.tsx";
import { Checkbox } from "./checkbox.tsx";
import { Chip } from "./chip.tsx";
import { IconButton } from "./icon-button.tsx";
import { SearchInput } from "./search-input.tsx";
import { Select } from "./select.tsx";
import { Switch } from "./switch.tsx";
import { TextInput } from "./text-input.tsx";

keepDomForThisFile();

test("a Button is a button; with href it is a link", () => {
  const view = render(
    <>
      <Button>Export</Button>
      <Button href="/about">About</Button>
    </>,
  );
  expect(view.getByRole("button", { name: "Export" }).tagName).toBe("BUTTON");
  expect(view.getByRole("link", { name: "About" }).getAttribute("href")).toBe("/about");
});

test("a Button announces pressed, and a loading or disabled one does not act", () => {
  const onClick = mock();
  const view = render(
    <>
      <Button pressed onClick={onClick}>
        Follow
      </Button>
      <Button loading onClick={onClick}>
        Saving
      </Button>
      <Button disabled onClick={onClick}>
        Off
      </Button>
    </>,
  );
  expect(view.getByRole("button", { name: "Follow" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(view.getByRole("button", { name: "Follow" }));
  fireEvent.click(view.getByRole("button", { name: "Saving" }));
  fireEvent.click(view.getByRole("button", { name: "Off" }));
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(view.getByRole("button", { name: "Saving" }).getAttribute("aria-busy")).toBe("true");
});

test("an IconButton is named by its label alone", () => {
  const view = render(<IconButton label="Close">×</IconButton>);
  expect(view.getByRole("button", { name: "Close" })).toBeTruthy();
});

test("form controls take their name from a label and mark invalid", () => {
  const view = render(
    <>
      <label>
        Name <TextInput invalid />
      </label>
      <SearchInput aria-label="Find a Product" />
      <label>
        Kind
        <Select>
          <option>One</option>
        </Select>
      </label>
      <Checkbox>Exploited only</Checkbox>
    </>,
  );
  expect(view.getByRole("textbox", { name: "Name" }).getAttribute("aria-invalid")).toBe("true");
  expect(view.getByRole("searchbox", { name: "Find a Product" })).toBeTruthy();
  expect(view.getByRole("combobox", { name: "Kind" })).toBeTruthy();
  expect(view.getByRole("checkbox", { name: "Exploited only" })).toBeTruthy();
});

test("a Switch reports and flips its state", () => {
  const onChange = mock();
  const view = render(
    <Switch checked={false} onCheckedChange={onChange}>
      Email alerts
    </Switch>,
  );
  const toggle = view.getByRole("switch", { name: "Email alerts" });
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(toggle);
  expect(onChange).toHaveBeenCalledWith(true);
});

test("a Chip is static text, or a toggle button when it has an action", () => {
  const onClick = mock();
  const view = render(
    <>
      <Chip mono>php/php-src</Chip>
      <Chip pressed onClick={onClick}>
        WordPress
      </Chip>
    </>,
  );
  expect(view.queryByRole("button", { name: "php/php-src" })).toBeNull();
  const toggle = view.getByRole("button", { name: "WordPress" });
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(toggle);
  expect(onClick).toHaveBeenCalled();
});

test("a toggle Chip keeps its trailing control, outside its own button", () => {
  const view = render(
    <Chip onClick={() => {}} trailing={<button type="button">Remove</button>}>
      PHP
    </Chip>,
  );
  const remove = view.getByRole("button", { name: "Remove" });
  expect(view.getByRole("button", { name: "PHP" }).contains(remove)).toBe(false);
});

test("a Card renders as the element asked for, and a Badge keeps its words", () => {
  const view = render(
    <Card as="section" variant="compact" aria-label="Box">
      <Badge variant="inverse">Exploited</Badge>
    </Card>,
  );
  expect(view.getByRole("region", { name: "Box" }).tagName).toBe("SECTION");
  expect(view.getByText("Exploited")).toBeTruthy();
});
