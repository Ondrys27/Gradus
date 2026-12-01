import { LOGO_COLORS, MARK } from "@/components/brand/logo-geometry";
import { APP_NAME } from "@/lib/constants";
import { PWA_COLORS } from "./colors";

/**
 * The page the service worker shows when a page cannot be loaded offline
 * (32.5). It is one static document with no stylesheet, script file or image
 * of its own (none of them would load offline either): the logo is inline,
 * the texts of every language are in it and a few lines pick the one the
 * app was last used in (`LOCALE_STORAGE_KEY`), else the browser's.
 * "Try again" reloads the address that failed; coming back online does too.
 */

/** The app's language, written by the app for this page (the cookie is not readable here). */
export const LOCALE_STORAGE_KEY = "gradus.locale";

export type OfflineTexts = { title: string; text: string; retry: string };

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function markSvg(): string {
  const { gradient, bar, bars } = MARK;
  const rects = bars
    .map((item) => {
      const fill = item.fill === "gradient" ? "url(#g)" : LOGO_COLORS[item.fill as "violet" | "teal"];
      return `<rect x="${item.x}" y="${item.y}" width="${bar.width}" height="${bar.height}" rx="${bar.radius}" fill="${fill}"/>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${MARK.width} ${MARK.height}" width="66" height="46" aria-hidden="true"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${gradient.x1}" y1="${gradient.y1}" x2="${gradient.x2}" y2="${gradient.y2}"><stop offset="0" stop-color="${LOGO_COLORS.violet}"/><stop offset="1" stop-color="${LOGO_COLORS.teal}"/></linearGradient></defs>${rects}</svg>`;
}

/** The whole document; `texts` by language, the first one is the fallback. */
export function offlinePageHtml(texts: Record<string, OfflineTexts>): string {
  const locales = Object.keys(texts);
  const fallback = locales[0]!;
  const first = texts[fallback]!;
  // JSON inside a script: no "</" may end the element early.
  const data = JSON.stringify(texts).replace(/</g, "\\u003c");
  const c = PWA_COLORS;
  return `<!doctype html>
<html lang="${fallback}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${c.canvas}">
<meta name="robots" content="noindex">
<title>${escapeHtml(first.title)} · ${APP_NAME}</title>
<style>
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:${c.canvas};color:${c.ink};font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;padding:calc(24px + env(safe-area-inset-top)) max(24px,env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left))}
h1{margin:8px 0 0;font-size:22px;line-height:1.25;font-weight:600}
p{margin:0;max-width:340px;font-size:15px;line-height:1.5;color:${c.inkSoft}}
button{margin-top:8px;min-height:44px;padding:0 20px;border:0;border-radius:12px;background:${c.violet};color:${c.ink};font:inherit;font-size:15px;font-weight:600;cursor:pointer}
button:focus-visible{outline:3px solid ${c.inkSoft};outline-offset:2px}
</style>
</head>
<body>
<main>
${markSvg()}
<h1 id="title">${escapeHtml(first.title)}</h1>
<p id="text">${escapeHtml(first.text)}</p>
<button id="retry" type="button">${escapeHtml(first.retry)}</button>
</main>
<script>
(function(){
var texts=${data};
var pick=null;
try{pick=localStorage.getItem(${JSON.stringify(LOCALE_STORAGE_KEY)})}catch(e){}
if(!texts[pick]){var nav=(navigator.language||"").slice(0,2).toLowerCase();pick=texts[nav]?nav:${JSON.stringify(fallback)}}
var t=texts[pick];
document.documentElement.lang=pick;
document.title=t.title+" · ${APP_NAME}";
document.getElementById("title").textContent=t.title;
document.getElementById("text").textContent=t.text;
var retry=document.getElementById("retry");
retry.textContent=t.retry;
retry.addEventListener("click",function(){location.reload()});
window.addEventListener("online",function(){location.reload()});
})();
</script>
</body>
</html>
`;
}
