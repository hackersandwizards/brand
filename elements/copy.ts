// Copy buttons alone, for a page that needs nothing else of behaviour.ts: call copyButtons() once
// the page is parsed. Its only stylesheet is sr-only.css, for the live region that announces the
// result. Each press dispatches a bubbling "hw-copy" event on the button, detail { ok }, so a page
// records a copy only where ok is true.

/** True the first time `node` is wired for `key`. The mark is a registered symbol on the node, so
 *  a second bundle of these files on the page sees it, and a clone of the node starts unwired. */
export const wireOnce = (node: object, key: string) => {
  const mark = Symbol.for(`hw-wired:${key}`);
  const marks = node as Record<symbol, true>;
  if (marks[mark]) return false;
  marks[mark] = true;
  return true;
};

const labels = new WeakMap<HTMLElement, Node[]>();
const latest = new WeakMap<HTMLElement, number>();
const shown = new Set<HTMLElement>();
let presses = 0;

/** Where a page's overlay content goes: the open modal, whose page behind is inert, the element that
 *  fills the screen, since nothing outside it is drawn, or the body. */
export function overlayHome() {
  const modal = document.querySelector("dialog:modal");
  const full = document.fullscreenElement;
  if (modal && !modal.contains(full)) return modal;
  return full && full !== document.documentElement ? full : document.body;
}
export const german = () => (document.documentElement.lang || "de").startsWith("de");

function containsCopyText(content: string | null, text: string) {
  if (content === null) throw new Error("Text content missing: copy selection candidate");
  return content.includes(text);
}

/** Whether `text` stands on the page outside the copy buttons, so selecting it is a way out. */
function onPage(text: string) {
  const t = text.trim();
  if (!t) return false;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (
      containsCopyText(n.textContent, t) &&
      el &&
      !el.closest("[data-hw-copy]") &&
      (el.checkVisibility?.() ?? el.getClientRects().length > 0)
    )
      return true;
  }
  return false;
}

// A live region is only announced if it exists before its first message, so it moves as a modal or
// full screen opens, not as a copy in there is announced. The region is kept, so the page is searched
// for it only once it has left the document.
let status: HTMLElement | null = null;
let following = false;
function copyStatus() {
  if (!status?.isConnected) {
    status = document.querySelector<HTMLElement>("[data-hw-copy-status]");
    if (!status) {
      status = document.createElement("div");
      status.className = "hw-sr-only";
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      status.setAttribute("data-hw-copy-status", "");
    }
  }
  const home = overlayHome();
  if (status.parentElement !== home) home.append(status);
  if (!following) {
    following = true;
    const follow = (e: Event) => e.target instanceof HTMLDialogElement && copyStatus();
    document.addEventListener("toggle", follow, true);
    document.addEventListener("close", follow, true);
    document.addEventListener("fullscreenchange", copyStatus);
  }
  return status;
}

/** Writes `text` through a hidden field on browsers without an available clipboard. */
function legacyCopy(text: string) {
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  // 16 px keeps a phone's Safari from zooming in on the focused field.
  field.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
  const back = document.activeElement as HTMLElement | null;
  overlayHome().append(field);
  field.select();
  // A phone's Safari selects nothing in a read-only field without a range.
  field.setSelectionRange(0, text.length);
  try {
    return document.execCommand("copy");
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "InvalidStateError")) throw error;
    return false;
  } finally {
    field.remove();
    back?.focus({ preventScroll: true });
  }
}

/** Writes `text` to the clipboard, through a hidden field where the Clipboard API is missing or
 *  refuses. */
async function write(text: string, clipboard: Clipboard | undefined) {
  if (typeof clipboard?.writeText !== "function") return legacyCopy(text);
  try {
    await clipboard.writeText(text);
    return true;
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "NotAllowedError")) throw error;
  }
  return legacyCopy(text);
}

function restore(button: HTMLElement, label: Node[] | undefined) {
  if (label === undefined) throw new Error("Copy label missing: button was not wired");
  button.replaceChildren(...label);
  shown.delete(button);
}

const COPY_MESSAGES = {
  copied: { de: "Kopiert", en: "Copied" },
  select: { de: "Kopieren fehlgeschlagen: Text markieren", en: "Copy failed: select the text" },
  failed: { de: "Kopieren fehlgeschlagen", en: "Copy failed" },
};

function copyOutcome(ok: boolean, text: string) {
  if (ok) return "copied";
  return onPage(text) ? "select" : "failed";
}

function showCopyOutcome(
  button: HTMLElement,
  outcome: keyof typeof COPY_MESSAGES,
  language: "de" | "en",
) {
  // The write that lands last holds the clipboard, so its button alone reads as copied.
  if (outcome === "copied")
    for (const other of shown) if (other !== button) restore(other, labels.get(other));
  for (const other of shown) if (!other.isConnected) shown.delete(other);
  shown.add(button);
  const message = COPY_MESSAGES[outcome][language];
  button.textContent = message;
  announceCopy(message);
}

/** Adds one transient announcement per completed press to the live region. */
function announceCopy(message: string) {
  const note = document.createElement("span");
  note.textContent = message;
  copyStatus().append(note);
  setTimeout(() => note.remove(), 1000);
}

/** Wires a button that copies its data-hw-copy text and shows it was copied, or that it failed, on
 *  itself in words, its own content coming back once another copy succeeds. A button that starts
 *  hidden shows once wired, so a page without script never offers it. */
export function copyButton(button: HTMLElement) {
  copyStatus();
  wire(button);
}

/** Reports the clipboard result and lets the latest press control its button label. */
async function pressCopyButton(button: HTMLElement) {
  const press = ++presses;
  latest.set(button, press);
  const language = german() ? "de" : "en";
  const text = button.dataset.hwCopy ?? "";
  const ok = await write(text, globalThis.navigator?.clipboard);
  button.dispatchEvent(new CustomEvent("hw-copy", { bubbles: true, detail: { ok } }));
  // A newer press of the same button decides what it says.
  if (latest.get(button) !== press) return;
  showCopyOutcome(button, copyOutcome(ok, text), language);
}

function wire(button: HTMLElement) {
  // copy.js and a behaviour.ts bundle on one page wire it once.
  if (!wireOnce(button, "copy")) return;
  labels.set(button, [...button.childNodes]);
  button.hidden = false;
  button.addEventListener("click", () => {
    pressCopyButton(button).catch(reportError);
  });
}

/** Wires every copy button in `root`. Safe to call again after adding markup. */
export function copyButtons(root: ParentNode = document) {
  const buttons = root.querySelectorAll<HTMLElement>("[data-hw-copy]");
  if (buttons.length) copyStatus();
  for (const button of buttons) wire(button);
}
