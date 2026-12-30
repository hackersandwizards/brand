import type { JSHandle, Page } from "puppeteer-core";
import {
  elementCornerFunctions,
  type nestedCornerFindings as NestedCornerFindings,
} from "./element-corners";
import {
  elementStyleFunctions,
  type diffElementStyles as DiffElementStyles,
  type snapshotStyles as SnapshotStyles,
  type StyleDifference,
} from "./element-values";
import type { ElementStyleRules } from "./element-properties";

// The declarations installed by installElementDom supply these names inside the page.
declare const snapshotStyles: typeof SnapshotStyles;
declare const diffElementStyles: typeof DiffElementStyles;
declare const nestedCornerFindings: typeof NestedCornerFindings;

export type ElementFinding = { element: string; label: string } & StyleDifference;

const SKIP = "[data-hw-reference], [data-hw-exception], [data-hw-shell]";

export type ElementReference = {
  css: string;
  selectors: Record<string, string>;
  styles: Record<string, ElementStyleRules>;
  settings: string[];
  tolerance: number;
  tokens: Record<string, string[]>;
};

type Instance = { element: string; el: Element; settings: [string, string][] };
type PageFocus = { node: HTMLElement | null; visible: boolean };
type ReferenceFocus = { got: PageFocus; want: PageFocus; restore: PageFocus };
type ElementSide = ReturnType<typeof readElementSide>;
type Reference = Instance & {
  clone: HTMLElement;
  focus: ReferenceFocus | null;
  actual: ElementSide;
};
type MountedReference = Reference & { host: HTMLSpanElement };

/** Identifies a rendered element in a finding. */
function elementLabel(el: Element) {
  return `${el.tagName.toLowerCase()}${el.classList[0] ? "." + el.classList[0] : ""} "${(el.textContent ?? "").trim().slice(0, 30)}"`;
}

/** The first instance missing each required token, plus settings on each measurable instance. */
function discoverElementInstances({ selectors, tokens, settings }: ElementReference) {
  const findings: ElementFinding[] = [];
  const missing = new Set<string>();
  const instances: Instance[] = [];
  for (const [element, selector] of Object.entries(selectors)) {
    for (const el of document.querySelectorAll(selector)) {
      // A hidden element draws nothing, so it is not measured (the corner rule below still reads it).
      if (el.closest(SKIP) || el.closest("[hidden]")) continue;
      const own = getComputedStyle(el);
      for (const token of tokens[element] ?? []) {
        const name = element + token;
        if (own.getPropertyValue(token).trim() || missing.has(name)) continue;
        missing.add(name);
        findings.push({
          element,
          label: elementLabel(el),
          prop: token,
          got: "undefined",
          want: "a value",
        });
      }
      instances.push({
        element,
        el,
        settings: settings.map((setting) => [setting, own.getPropertyValue(setting).trim()]),
      });
    }
  }
  return { instances, findings };
}

// The element the page focused (a story's focused state): an instance holding it is read, and
// its reference too, while the same node holds focus, since a computed style reads the live state.
function initialPageFocus(): PageFocus {
  const node =
    document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null;
  return { node, visible: node?.matches(":focus-visible") ?? false };
}

/** The node in `copy` at the place `node` holds in `root`. */
function counterpart(root: Element, copy: HTMLElement, node: Element) {
  const path: number[] = [];
  for (let n = node; n !== root;) {
    const parent = n.parentElement;
    if (parent === null)
      throw new Error("Focus target parent missing: inside the measured element");
    path.unshift([...parent.children].indexOf(n));
    n = parent;
  }
  const target = path.pop();
  if (target === undefined) return copy;
  const parent = path.reduce<Element>((el, i) => {
    const child = el.children[i];
    if (child === undefined) throw new Error(`Focus target child missing: reference index ${i}`);
    return child;
  }, copy);
  const counterpart = parent.children[target];
  return counterpart === undefined ? null : (counterpart as HTMLElement);
}

// Each side's focus target: the focus ring's own element, else the page's focused node inside the
// instance and its place in the reference.
function referenceFocus(
  { element, el, clone }: Instance & { clone: HTMLElement },
  restore: PageFocus,
): ReferenceFocus | null {
  if (element === "focus-ring")
    return {
      got: { node: el as HTMLElement, visible: true },
      want: { node: clone, visible: true },
      restore,
    };
  if (!restore.node || !el.contains(restore.node)) return null;
  return {
    got: restore,
    want: { node: counterpart(el, clone, restore.node), visible: restore.visible },
    restore,
  };
}

/** Clones an instance, locates its focus target and reads its live styles before changing the page. */
function cloneElementInstance(
  instance: Instance,
  active: PageFocus,
  rules: ElementStyleRules,
): Reference {
  const clone = instance.el.cloneNode(true) as HTMLElement;
  const focus = referenceFocus({ ...instance, clone }, active);
  let actual: ElementSide;
  try {
    actual = readElementSide(instance.el, rules, focus?.got);
  } finally {
    if (focus) {
      if (focus.restore.node) focus.restore.node.focus({ focusVisible: focus.restore.visible });
      else focus.got.node?.blur();
    }
  }
  return { ...instance, clone, focus, actual };
}

/** Wraps the reference in a bare box with the class that provides its styling context. */
function referenceWrapper(className: string, inner: Element) {
  const wrap = document.createElement("div");
  wrap.className = className;
  wrap.append(inner);
  return wrap;
}

/** Loose links inherit their rules from an enclosing link group. */
function linkReference({ el, clone }: Reference) {
  return el.classList.contains("hw-link") ? clone : referenceWrapper("hw-links", clone);
}

// A field or button in a field row, or a field under a floating label, takes its parent's
// rules: the reference sits in a bare copy of that parent.
function fieldReference(inner: Element, parent: Element | null) {
  if (!parent?.matches(".hw-field-row, .hw-form-float")) return inner;
  const wrap = referenceWrapper(
    parent.matches(".hw-field-row") ? "hw-field-row" : "hw-form-float",
    inner,
  );
  if (parent.hasAttribute("data-joined")) wrap.setAttribute("data-joined", "");
  return wrap;
}

// A label on a wash takes the wash's hue colours (label.css): the reference sits in a copy of
// that box.
function labelReference(inner: Element, parent: Element | null) {
  const wash = parent?.closest('.hw-status, .hw-callout, .hw-card[data-variant="tint"]');
  if (!wash) return inner;
  const wrap = wash.cloneNode(false) as HTMLElement;
  wrap.removeAttribute("id");
  wrap.removeAttribute("style");
  wrap.append(inner);
  return wrap;
}

/** The wrappers reproducing a reference's context, in order from the clone outwards. */
function referenceFrame(sample: Reference) {
  const { element, el, clone, settings } = sample;
  clone.removeAttribute("id");
  clone.removeAttribute("style");
  for (const [setting, value] of settings) if (value) clone.style.setProperty(setting, value);
  const inner = element === "link" ? linkReference(sample) : clone;
  const field = fieldReference(inner, el.parentElement);
  const wrappers: Partial<Record<string, () => Element>> = {
    label: () => labelReference(field, el.parentElement),
    "focus-ring": () => referenceWrapper("hw-focus-ring", field),
  };
  const frame = document.createElement("div");
  const theme = el.closest("[data-theme]")?.getAttribute("data-theme");
  if (theme) frame.setAttribute("data-theme", theme);
  frame.append(wrappers[element]?.() ?? field);
  return frame;
}

// A table part takes no shadow root and a row no span: the reference to a cell or a row then
// follows the table. Anything inside a cell keeps its reference in the cell, under its type. A
// box's reference follows its target label, which it would otherwise widen.
function referenceAnchor(el: Element) {
  if (el.matches("tr, td, th, thead, tbody, tfoot")) {
    const table = el.closest("table");
    if (table) return table;
  }
  return el.parentElement?.closest(".hw-check-target") ?? el;
}

/** Places one isolated reference with the brand stylesheet beside the instance. */
function mountElementReference(sample: Reference, sheet: CSSStyleSheet): MountedReference {
  const frame = referenceFrame(sample);
  const host = document.createElement("span");
  host.setAttribute("data-hw-reference", "");
  referenceAnchor(sample.el).after(host);
  const root = host.attachShadow({ mode: "open" });
  root.adoptedStyleSheets = [sheet];
  root.append(frame);
  return { ...sample, host };
}

/** Reads an instance or reference and its named parts after focusing its target. */
function readElementSide(el: Element, { own, parts }: ElementStyleRules, focus?: PageFocus) {
  focus?.node?.focus({ focusVisible: focus.visible });
  return {
    own: snapshotStyles(el, own),
    parts: parts.map(({ selector, properties }) => {
      const part = el.querySelector(selector);
      return part && snapshotStyles(part, properties);
    }),
  };
}

/** The properties compared as drawn: a worded control is as wide as its word or its row makes it. */
function drawnProperties(el: Element, own: string[]) {
  return el.matches(".hw-icon-button[data-text]") ? own.filter((prop) => prop !== "width") : own;
}

/** A worded control's width compared as declared (auto), so one of its own is still found. */
function declaredWidthFindings(el: Element, clone: Element) {
  const [got, want] = [el, clone].map((side) => String(side.computedStyleMap().get("width")));
  return got === want ? [] : [{ prop: "width", got, want }];
}

/** Findings for one instance and its reference, with the page's original focus restored. */
function readElementPair(
  { el, clone, element, focus, actual }: MountedReference,
  rules: ElementStyleRules,
  tolerance: number,
) {
  const reference = readElementSide(clone, rules, focus?.want);
  if (focus) {
    focus.want.node?.blur();
    focus.restore.node?.focus({ focusVisible: focus.restore.visible });
  }
  const label = elementLabel(el);
  const findings: ElementFinding[] = [];
  const own = drawnProperties(el, rules.own);
  if (element === "focus-ring" && actual.own["outline-style"] === "none") {
    const want = reference.own["outline-style"];
    if (want === undefined) throw new Error("Reference style missing: focus-ring outline-style");
    findings.push({ element, label, prop: "outline-style", got: "none", want });
  }
  const drawn = { actual: actual.own, reference: reference.own };
  const differences = diffElementStyles(drawn, own, tolerance);
  if (own !== rules.own) differences.push(...declaredWidthFindings(el, clone));
  for (const difference of differences) findings.push({ element, label, ...difference });

  rules.parts.forEach(({ selector, properties }, i) => {
    const [got, want] = [actual.parts[i], reference.parts[i]];
    if (!got || !want) return;
    for (const difference of diffElementStyles(
      { actual: got, reference: want },
      properties,
      tolerance,
    ))
      findings.push({ element, label: `${label} ${selector}`, ...difference });
  });
  return findings;
}

/** Runs in the page: each hub element against its reference, as findings plus the exceptions found. */
function compareElementPage(reference: ElementReference) {
  const active = initialPageFocus();
  // In passes, so the page restyles twice rather than once per instance: read every instance's
  // settings and tokens, insert every reference, then read every pair.
  const { instances, findings } = discoverElementInstances(reference);
  findings.push(...nestedCornerFindings());
  // Every clone and live read before any reference goes in, so none holds another instance's
  // reference and sibling selectors (+, ~, :only-child) on the live page are measured undisturbed.
  const clones = instances.map((instance) =>
    cloneElementInstance(instance, active, reference.styles[instance.element]),
  );
  // A constructed sheet, which no page policy's style-src refuses, as it would a <style>.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(reference.css);
  const mounted: MountedReference[] = [];
  try {
    for (const clone of clones) mounted.push(mountElementReference(clone, sheet));
    for (const pair of mounted)
      findings.push(...readElementPair(pair, reference.styles[pair.element], reference.tolerance));
  } finally {
    for (const { host } of mounted) host.remove();
  }
  const exceptions = [...document.querySelectorAll("[data-hw-exception]")].map((el) => {
    const name = el.getAttribute("data-hw-exception");
    if (name === null) throw new Error(`Exception name missing: ${elementLabel(el)}`);
    return name;
  });
  return { findings, seen: [...new Set(instances.map(({ element }) => element))], exceptions };
}

type ElementDom = {
  compare: (reference: ElementReference) => ReturnType<typeof compareElementPage>;
};

/** Installs the named readers with Puppeteer’s evaluateHandle, without a script tag or page global. */
export async function installElementDom(page: Page) {
  const functions = [
    ...elementStyleFunctions,
    ...elementCornerFunctions,
    elementLabel,
    discoverElementInstances,
    initialPageFocus,
    counterpart,
    referenceFocus,
    cloneElementInstance,
    referenceWrapper,
    linkReference,
    fieldReference,
    labelReference,
    referenceFrame,
    referenceAnchor,
    mountElementReference,
    readElementSide,
    drawnProperties,
    declaredWidthFindings,
    readElementPair,
    compareElementPage,
  ];
  const declarations = functions.map((fn) => fn.toString()).join("\n");
  return (await page.evaluateHandle(`(() => {
    const SKIP = ${JSON.stringify(SKIP)};
    ${declarations}
    return { compare: compareElementPage };
  })()`)) as JSHandle<ElementDom>;
}
