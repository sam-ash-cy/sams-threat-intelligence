import { fireEvent } from "@testing-library/react";

/**
 * Types into a React-controlled text box under happy-dom. Bun loads React DOM
 * before a test file's DOM exists, so React falls back to watching key events
 * on the focused box for `onChange`; and happy-dom keeps the native `value`
 * setter further up the prototype chain than Testing Library looks. So: focus,
 * set the value natively, then send input and keyup.
 */
export function typeInto(input: HTMLElement, text: string) {
  input.focus();
  let proto: object | null = Object.getPrototypeOf(input);
  while (proto && !Object.getOwnPropertyDescriptor(proto, "value")?.set) {
    proto = Object.getPrototypeOf(proto);
  }
  if (!proto) throw new Error("typeInto needs a text box");
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(input, text);
  fireEvent.input(input);
  fireEvent.keyUp(input);
}
