import "server-only";
import { serverTranslator } from "@/i18n/server-translator";
import { APP_NAME } from "@/lib/constants";
import { escapeHtml } from "@/lib/email/resend";
import type { EmailLine } from "../notify-logic";

/**
 * The e-mail about tasks (34.2): what happened to which task and who did it,
 * a link to each task and to the settings. Never the text of a comment: it
 * stays in the app.
 */

export type TaskEmail = { subject: string; text: string; html: string };

export function taskEmail(
  lines: readonly (EmailLine & { href: string | null })[],
  data: { mode: "instant" | "digest"; settingsUrl: string | null },
  locale: string | null,
): TaskEmail {
  const t = serverTranslator(locale);
  const someone = t("email.tasks.someone");
  const untitled = t("email.tasks.untitled");
  const items = lines.map((line) => {
    const text = t(`email.tasks.lines.${line.kind}`, {
      name: line.actorName || someone,
      title: line.taskTitle || untitled,
    });
    return {
      text: line.count > 1 ? t("email.tasks.times", { line: text, count: line.count }) : text,
      href: line.href,
    };
  });
  const intro =
    data.mode === "digest"
      ? t("email.tasks.introDigest", { appName: APP_NAME })
      : t("email.tasks.intro", { appName: APP_NAME });
  const open = t("email.tasks.open");
  const settings = t("email.tasks.settings");

  const text = [
    intro,
    "",
    ...items.map((item) => `• ${item.text}${item.href ? `\n  ${item.href}` : ""}`),
    ...(data.settingsUrl ? ["", `${settings}: ${data.settingsUrl}`] : []),
  ].join("\n");

  const list = items
    .map(
      (item) =>
        `<li style="margin:0 0 8px">${escapeHtml(item.text)}${
          item.href
            ? ` · <a href="${escapeHtml(item.href)}" style="color:#7C5CFF">${escapeHtml(open)}</a>`
            : ""
        }</li>`,
    )
    .join("\n");
  const footer = data.settingsUrl
    ? `<p style="margin:16px 0 0;font-size:13px;color:#6b6b80"><a href="${escapeHtml(data.settingsUrl)}" style="color:#6b6b80">${escapeHtml(settings)}</a></p>`
    : "";
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#1a1a2e;max-width:560px">
<p style="margin:0 0 12px;font-size:15px;line-height:1.5">${escapeHtml(intro)}</p>
<ul style="margin:0 0 12px;padding-left:20px;font-size:15px;line-height:1.5">
${list}
</ul>
${footer}
</div>`;

  const subject =
    data.mode === "digest"
      ? t("email.tasks.subjectDigest", { appName: APP_NAME, count: lines.length })
      : lines.length === 1
        ? t("email.tasks.subjectOne", {
            appName: APP_NAME,
            title: lines[0]!.taskTitle || untitled,
          })
        : t("email.tasks.subject", { appName: APP_NAME, count: lines.length });
  return { subject, text, html };
}
