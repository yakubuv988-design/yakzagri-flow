/**
 * Unit tests for the dialog focus-trap helpers (`getFocusableElements` and `trapFocus`).
 */

import { getFocusableElements, trapFocus } from "@/lib/a11y/focusTrap";

function makeVisible(el: HTMLElement): void {
  Object.defineProperty(el, "offsetWidth", { value: 100, configurable: true });
  Object.defineProperty(el, "offsetHeight", { value: 24, configurable: true });
}

function mount(html: string, visible = true): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.appendChild(root);
  if (visible) {
    root.querySelectorAll<HTMLElement>("*").forEach(makeVisible);
  }
  return root;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("getFocusableElements", () => {
  it("returns visible focusable elements in document order", () => {
    const root = mount(`
      <input id="a" />
      <button id="b">b</button>
      <a id="c" href="/x">c</a>
      <select id="d"></select>
      <textarea id="e"></textarea>
      <div id="f" tabindex="0">custom</div>
    `);

    expect(getFocusableElements(root).map((el) => el.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
    ]);
  });

  it("skips disabled, hidden, aria-hidden, display:none, visibility:hidden, and zero-size elements", () => {
    const root = mount(
      `
      <button id="disabled" disabled>disabled</button>
      <button id="attr-hidden" hidden>hidden</button>
      <button id="aria-hidden" aria-hidden="true">aria</button>
      <button id="display-none" style="display: none">none</button>
      <button id="vis-hidden" style="visibility: hidden">vis</button>
      <button id="tab-neg" tabindex="-1">neg</button>
      <input id="valid" />
      <button id="zero-size">zero</button>
    `,
      false,
    );

    const valid = root.querySelector<HTMLElement>("#valid")!;
    makeVisible(valid);
    root
      .querySelectorAll<HTMLElement>(
        "#disabled, #attr-hidden, #aria-hidden, #display-none, #vis-hidden, #tab-neg",
      )
      .forEach(makeVisible);

    expect(getFocusableElements(root).map((el) => el.id)).toEqual(["valid"]);
  });
});

describe("trapFocus", () => {
  it("focuses initialFocus when provided and inside container, and restores focus on release", () => {
    const trigger = document.createElement("button");
    trigger.id = "trigger";
    document.body.appendChild(trigger);
    trigger.focus();

    const root = mount(`<button id="first">1</button><button id="second">2</button>`);
    const second = root.querySelector<HTMLElement>("#second")!;

    const release = trapFocus(root, { initialFocus: second });
    expect(document.activeElement).toBe(second);

    release();
    expect(document.activeElement).toBe(trigger);
  });

  it("falls back to container when no focusable children exist and handles Tab without escaping", () => {
    const root = mount(`<p>no controls</p>`);
    const release = trapFocus(root, { restoreFocus: false });

    expect(root.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement).toBe(root);

    const tabEvent = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(root);

    release();
  });

  it("wraps Tab forward from last to first and Shift+Tab backward from first to last", () => {
    const root = mount(`<button id="a">a</button><button id="b">b</button>`);
    const a = root.querySelector<HTMLElement>("#a")!;
    const b = root.querySelector<HTMLElement>("#b")!;

    const release = trapFocus(root);
    expect(document.activeElement).toBe(a);

    // Shift+Tab on first wraps to last
    const shiftTab = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(shiftTab);
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(b);

    // Tab on last wraps to first
    const forwardTab = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(forwardTab);
    expect(forwardTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(a);

    // Non-Tab/non-Escape key is ignored
    const otherKey = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(otherKey);
    expect(otherKey.defaultPrevented).toBe(false);

    release();
  });

  it("invokes onEscape on Escape key and ignores Escape when callback is absent", () => {
    const onEscape = jest.fn();
    const root = mount(`<button id="a">a</button>`);

    const releaseWithCb = trapFocus(root, { onEscape });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);
    releaseWithCb();

    const releaseNoCb = trapFocus(root);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    releaseNoCb();
  });

  it("pulls focus back into the container when focusin occurs outside", () => {
    const outside = document.createElement("button");
    outside.id = "outside";
    document.body.appendChild(outside);

    const root = mount(`<button id="inside">inside</button>`);
    const inside = root.querySelector<HTMLElement>("#inside")!;

    const release = trapFocus(root);
    outside.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(document.activeElement).toBe(inside);

    release();
  });
});
