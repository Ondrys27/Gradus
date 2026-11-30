import type { Page } from "@playwright/test";

/**
 * The phone audit (31.2): what every screen must hold at 360, 390 and 430 px.
 * The checks run inside the page, on the DOM as the browser laid it out:
 *
 *  - `overflow`: the page itself is wider than the window (horizontal scroll),
 *  - `cut`: an element with text is wider than its box (ellipsis or clipped),
 *    or clamped to fewer lines than its text needs,
 *  - `overlap`: two clickable elements share more than a few pixels,
 *  - `covered`: the middle of a clickable element hits another element (it is
 *    under the bottom bar, under Grady, under a sticky header),
 *  - `small`: a clickable element is under 44 × 44 px,
 *  - `underBar`: at the end of the page, text or a control sits under the
 *    bottom bar or the Grady button.
 *
 * Exceptions are marked in the markup: `data-mobile-ok="cut"`, `"size"`,
 * `"overlap"` or `"all"` on the element or an ancestor, each one on purpose.
 */

export const MOBILE_WIDTHS = [360, 390, 430] as const;
export type MobileWidth = (typeof MOBILE_WIDTHS)[number];

/** The phone's screen height in the tests: tall enough for one screen of content. */
export const MOBILE_HEIGHT = 800;
/** Apple's and Google's minimum for a finger. */
export const TARGET_PX = 44;

export type FindingKind = "overflow" | "cut" | "overlap" | "covered" | "small" | "underBar";

export type Finding = {
  kind: FindingKind;
  /** What the element is: tag, test id or label, a bit of its text. */
  what: string;
  /** What is wrong, in numbers. */
  detail: string;
};

type Rect = { x: number; y: number; w: number; h: number };

/**
 * Runs in the browser. Everything it needs is passed in; nothing from the
 * test's scope is visible here.
 */
function auditInPage(args: { targetPx: number; phase: "static" | "viewport" | "bottom" }): Finding[] {
  const { targetPx, phase } = args;
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const rectOf = (el: Element): Rect => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  };
  const fmt = (r: Rect) => `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.w)}×${Math.round(r.h)}`;

  const okFor = (el: Element, flag: string) => {
    const marked = el.closest("[data-mobile-ok]");
    if (!marked) return false;
    const flags = (marked.getAttribute("data-mobile-ok") ?? "").split(/\s+/);
    return flags.includes("all") || flags.includes(flag);
  };

  const describe = (el: Element): string => {
    const tag = el.tagName.toLowerCase();
    const id = el.getAttribute("data-testid") ?? el.getAttribute("data-tour") ?? el.getAttribute("data-tutorial");
    const label = el.getAttribute("aria-label");
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 50);
    const cls = (el.getAttribute("class") ?? "").split(/\s+/).slice(0, 4).join(" ");
    return [tag, id ? `#${id}` : "", label ? `[${label.slice(0, 40)}]` : "", text ? `"${text}"` : "", cls ? `.${cls}` : ""]
      .filter(Boolean)
      .join(" ");
  };

  const add = (kind: FindingKind, el: Element, detail: string) => {
    const what = describe(el);
    const key = `${kind}|${what}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ kind, what, detail });
  };

  // An open modal scopes the audit: the page under it is covered on purpose.
  const modals = [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].filter(
    (el) => el.checkVisibility(),
  );
  const root: Element = modals.length ? modals[modals.length - 1]! : document.body;

  const skipped = (el: Element): boolean => {
    for (let node: Element | null = el; node && node !== root; node = node.parentElement) {
      if (node.getAttribute("aria-hidden") === "true" || node.hasAttribute("inert")) return true;
      if (node.hasAttribute("data-mobile-skip")) return true;
      const tag = node.tagName;
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TEMPLATE") return true;
    }
    return false;
  };

  const visible = (el: Element): boolean => {
    if (!(el instanceof HTMLElement)) return false;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = rectOf(el);
    return r.w > 0 && r.h > 0;
  };

  const all = [...root.querySelectorAll<HTMLElement>("*")].filter((el) => !skipped(el) && visible(el));

  if (phase === "static") {
    // 1. The page is wider than the window.
    const docWidth = document.documentElement.scrollWidth;
    if (!modals.length && docWidth > vw + 1) {
      const culprits = all
        .filter((el) => {
          const r = rectOf(el);
          return r.x + r.w > vw + 1 && getComputedStyle(el).position !== "fixed";
        })
        .sort((a, b) => rectOf(b).x + rectOf(b).w - (rectOf(a).x + rectOf(a).w))
        .slice(0, 3);
      add(
        "overflow",
        document.body,
        `page ${docWidth} px in a ${vw} px window; widest: ${culprits.map(describe).join(" | ") || "?"}`,
      );
    }

    // 2. Text cut off: wider than its box, or clamped to fewer lines than it has.
    for (const el of all) {
      const tag = el.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "SVG" || tag === "BODY" || tag === "HTML") continue;
      const ownText = [...el.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim().length > 0,
      );
      if (!ownText) continue;
      const style = getComputedStyle(el);
      if (style.overflowX === "auto" || style.overflowX === "scroll") continue;
      if (el.clientWidth === 0 && style.display === "inline") continue;
      if (okFor(el, "cut")) continue;
      const wide = el.scrollWidth - el.clientWidth;
      if (el.clientWidth > 0 && wide > 1) {
        add("cut", el, `text ${el.scrollWidth} px in ${el.clientWidth} px (${fmt(rectOf(el))})`);
        continue;
      }
      const clamp = style.getPropertyValue("-webkit-line-clamp");
      if (clamp && clamp !== "none" && el.scrollHeight - el.clientHeight > 2) {
        add("cut", el, `clamped to ${clamp} line(s), needs ${el.scrollHeight} px of ${el.clientHeight} px`);
      }
    }
  }

  const clickableSelector =
    'a[href], button, [role="button"], [role="menuitem"], [role="tab"], [role="checkbox"], [role="switch"], [role="radio"], [role="option"], input:not([type="hidden"]), select, textarea, summary';
  const clickables = all.filter((el) => el.matches(clickableSelector) && !el.matches(":disabled"));

  /** The rect a finger aims at: a bare checkbox or radio counts with its label. */
  const targetRect = (el: HTMLElement): Rect => {
    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
      const label = el.closest("label") ?? (el.id ? document.querySelector(`label[for="${el.id}"]`) : null);
      if (label) return rectOf(label);
    }
    return rectOf(el);
  };

  if (phase === "static") {
    // 3. Too small for a finger.
    for (const el of clickables) {
      if (okFor(el, "size")) continue;
      const style = getComputedStyle(el);
      // A link inside running text is as tall as the text; that is fine.
      if (el.tagName === "A" && style.display === "inline") continue;
      if (el.matches('input[type="range"], input[type="color"], select, textarea')) continue;
      const r = targetRect(el);
      if (Math.min(r.w, r.h) < targetPx - 0.5) {
        add("small", el, `${Math.round(r.w)} × ${Math.round(r.h)} px (needs ${targetPx}) at ${fmt(r)}`);
      }
    }

    // 4. Two clickable elements over each other.
    const fixed = (el: Element) => {
      for (let node: Element | null = el; node; node = node.parentElement) {
        const position = getComputedStyle(node).position;
        if (position === "fixed" || position === "sticky") return true;
      }
      return false;
    };
    const rects = clickables.map((el) => ({ el, r: rectOf(el), fixed: fixed(el) }));
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i]!;
        const b = rects[j]!;
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        // A bar fixed over the page meets scrolling content all the time; the
        // bottom of the page (`underBar`) is where that must not happen.
        if (a.fixed !== b.fixed) continue;
        if (okFor(a.el, "overlap") || okFor(b.el, "overlap")) continue;
        const ox = Math.min(a.r.x + a.r.w, b.r.x + b.r.w) - Math.max(a.r.x, b.r.x);
        const oy = Math.min(a.r.y + a.r.h, b.r.y + b.r.h) - Math.max(a.r.y, b.r.y);
        if (ox > 4 && oy > 4) {
          add("overlap", a.el, `${Math.round(ox)} × ${Math.round(oy)} px with ${describe(b.el)}`);
        }
      }
    }
  }

  if (phase === "viewport") {
    // 5. The middle of a clickable element on screen must hit itself.
    for (const el of clickables) {
      const r = rectOf(el);
      const top = Math.max(r.y, 0);
      const bottom = Math.min(r.y + r.h, vh);
      const left = Math.max(r.x, 0);
      const right = Math.min(r.x + r.w, vw);
      if (bottom - top < 8 || right - left < 8) continue;
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      if (!hit) continue;
      if (hit === el || el.contains(hit) || hit.contains(el)) continue;
      if (okFor(el, "overlap") || okFor(hit, "overlap")) continue;
      // A tooltip or a toast passing by is not a layout.
      if (hit.closest('[role="tooltip"], [role="status"], [data-sonner-toaster]')) continue;
      add("covered", el, `at ${fmt(r)} covered by ${describe(hit)}`);
    }
  }

  if (phase === "bottom") {
    // 6. Nothing of the page may end under the bottom bar or Grady.
    const bars = [
      ...document.querySelectorAll<HTMLElement>('nav[aria-label] [data-tour^="nav-"], [data-tour="grady"]'),
    ]
      .map((el) => (el.matches('[data-tour="grady"]') ? el : el.closest("nav")) as HTMLElement | null)
      .filter((el): el is HTMLElement => Boolean(el && el.checkVisibility()))
      .filter((el, index, list) => list.indexOf(el) === index);
    if (bars.length && !modals.length) {
      const barRects = bars.map((bar) => ({ bar, r: rectOf(bar) }));
      for (const el of all) {
        if (bars.some((bar) => bar.contains(el) || el.contains(bar))) continue;
        if (getComputedStyle(el).position === "fixed") continue;
        const isText = [...el.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim().length > 0,
        );
        if (!isText && !el.matches(clickableSelector)) continue;
        const r = rectOf(el);
        if (r.y + r.h <= 0 || r.y >= vh) continue;
        for (const { bar, r: b } of barRects) {
          const ox = Math.min(r.x + r.w, b.x + b.w) - Math.max(r.x, b.x);
          const oy = Math.min(r.y + r.h, b.y + b.h) - Math.max(r.y, b.y);
          if (ox > 4 && oy > 4 && !okFor(el, "overlap")) {
            add("underBar", el, `at ${fmt(r)} under ${describe(bar)}`);
          }
        }
      }
    }
  }

  return findings;
}

async function settle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/**
 * Audits the page as it is: the static checks once, the hit test on every
 * screen while scrolling down, and the bottom bar check at the end. Scrolls
 * back to the top afterwards.
 */
export async function auditMobilePage(page: Page): Promise<Finding[]> {
  const findings: Finding[] = [];
  const push = (list: Finding[]) => {
    for (const finding of list) {
      if (!findings.some((f) => f.kind === finding.kind && f.what === finding.what)) findings.push(finding);
    }
  };
  await settle(page);
  push(await page.evaluate(auditInPage, { targetPx: TARGET_PX, phase: "static" as const }));

  // Sweep the page screen by screen for the hit test, then the bottom.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const vh = page.viewportSize()?.height ?? MOBILE_HEIGHT;
  let y = 0;
  for (let step = 0; step < 40; step += 1) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await settle(page);
    push(await page.evaluate(auditInPage, { targetPx: TARGET_PX, phase: "viewport" as const }));
    if (y + vh >= height) break;
    y += Math.floor(vh * 0.8);
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await settle(page);
  push(await page.evaluate(auditInPage, { targetPx: TARGET_PX, phase: "bottom" as const }));
  await page.evaluate(() => window.scrollTo(0, 0));
  return findings;
}

export function formatFindings(findings: readonly Finding[]): string {
  return findings.map((f) => `- [${f.kind}] ${f.what} — ${f.detail}`).join("\n");
}
