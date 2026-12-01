import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CHAT_ATTACHMENT_TARGET_USD, CHAT_MESSAGE_TARGET_USD } from "@/features/grady/chat-settings";
import { aiModelById } from "@/features/grady/models";
import { formatDateTime, formatNumber, formatUsd, type IsoDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ADMIN_PATH } from "../access";
import { averageWithoutFiles, lastWeek } from "../chat-costs";
import { ADMIN_FORMAT_SETTINGS } from "../format-metric";
import { safe } from "../server/metrics-data";
import { loadChatMessageCosts, loadTopCalls } from "../server/chat-costs-data";
import { peopleNamer } from "../server/people";
import { AdminCard, AdminEmpty } from "./blocks";

const usd = (value: number | null) => (value === null ? "–" : formatUsd(value, ADMIN_FORMAT_SETTINGS));
const count = (value: number) => formatNumber(value, {}, ADMIN_FORMAT_SETTINGS);

/**
 * What one chat message costs over the last seven days (step 31.1): the
 * average message (without and with a file, against the targets), the
 * costliest one, the share of the prompt read from the cache and the ten
 * costliest calls of the week with their tokens. On AI and Grady for all
 * accounts, on a user's detail for that account.
 */
export async function ChatCostsCard({
  today,
  userId = null,
  includeInternal = false,
}: {
  today: IsoDate;
  userId?: string | null;
  includeInternal?: boolean;
}) {
  const week = lastWeek(today);
  const [t, costs, calls] = await Promise.all([
    getTranslations("admin.ai.chatCosts"),
    safe("chat message costs", () => loadChatMessageCosts({ ...week, userId, includeInternal })),
    safe("ai top calls", () => loadTopCalls({ ...week, userId, includeInternal })),
  ]);
  const nameOf = await peopleNamer(
    calls.ok ? [...new Set(calls.data.map((call) => call.userId))] : [],
  );
  const plain = costs.ok ? averageWithoutFiles(costs.data) : null;
  const files = costs.ok && costs.data.withFiles > 0 ? costs.data.avgWithFilesUsd : null;
  const figures = costs.ok
    ? [
        { key: "messages", value: count(costs.data.messages) },
        {
          key: "average",
          value: usd(plain),
          bad: plain !== null && plain > CHAT_MESSAGE_TARGET_USD,
          hint: t("target", { value: usd(CHAT_MESSAGE_TARGET_USD) }),
        },
        {
          key: "averageFiles",
          value: usd(files),
          bad: files !== null && files > CHAT_ATTACHMENT_TARGET_USD,
          hint: t("target", { value: usd(CHAT_ATTACHMENT_TARGET_USD) }),
        },
        { key: "max", value: usd(costs.data.maxUsd) },
        {
          key: "cacheShare",
          value:
            costs.data.cacheShare === null
              ? "–"
              : formatNumber(costs.data.cacheShare, { style: "percent" }, ADMIN_FORMAT_SETTINGS),
        },
      ]
    : [];

  return (
    <AdminCard
      title={t(userId ? "titleUser" : "title")}
      description={t("description")}
      id="ai-chat-costs"
      wide
    >
      {costs.ok ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
          {figures.map((figure) => (
            <div key={figure.key} className="flex min-w-0 flex-col gap-0.5">
              <dt className="line-clamp-2 text-xs break-words text-ink-muted">{t(`figures.${figure.key}`)}</dt>
              <dd
                className={cn(
                  "text-lg font-semibold tabular-nums",
                  "bad" in figure && figure.bad ? "text-pink" : "text-ink",
                )}
              >
                {figure.value}
              </dd>
              {"hint" in figure && figure.hint && (
                <dd className="text-xs text-ink-muted">{figure.hint}</dd>
              )}
            </div>
          ))}
        </dl>
      ) : (
        <AdminEmpty hint={t("unavailable")} />
      )}

      <h3 className="mt-4 text-sm font-medium text-ink">{t("topTitle")}</h3>
      {calls.ok && calls.data.length > 0 ? (
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-muted">
                <th className="px-1 py-1.5 font-normal">{t("columns.at")}</th>
                {!userId && <th className="px-1 py-1.5 font-normal">{t("columns.user")}</th>}
                <th className="px-1 py-1.5 font-normal">{t("columns.feature")}</th>
                <th className="px-1 py-1.5 font-normal">{t("columns.model")}</th>
                <th className="px-1 py-1.5 text-right font-normal">{t("columns.input")}</th>
                <th className="px-1 py-1.5 text-right font-normal">{t("columns.cacheRead")}</th>
                <th className="px-1 py-1.5 text-right font-normal">{t("columns.cacheWrite")}</th>
                <th className="px-1 py-1.5 text-right font-normal">{t("columns.output")}</th>
                <th className="px-1 py-1.5 text-right font-normal">{t("columns.cost")}</th>
              </tr>
            </thead>
            <tbody>
              {calls.data.map((call) => (
                <tr key={call.id} className="border-t border-line">
                  <td className="px-1 py-1.5 whitespace-nowrap text-ink-soft tabular-nums">
                    {formatDateTime(new Date(call.at), ADMIN_FORMAT_SETTINGS)}
                  </td>
                  {!userId && (
                    <td className="max-w-40 truncate px-1 py-1.5">
                      <Link
                        href={`${ADMIN_PATH}/uzivatele/${call.userId}`}
                        className="text-ink hover:underline"
                      >
                        {nameOf(call.userId)}
                      </Link>
                    </td>
                  )}
                  <td className="px-1 py-1.5 text-ink-soft">
                    {call.purpose}
                    {call.hasFiles ? ` · ${t("withFile")}` : ""}
                  </td>
                  <td className="px-1 py-1.5 whitespace-nowrap text-ink-soft">
                    {aiModelById(call.model)?.name ?? call.model}
                  </td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{count(call.inputTokens)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{count(call.cacheReadTokens)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{count(call.cacheWriteTokens)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{count(call.outputTokens)}</td>
                  <td className="px-1 py-1.5 text-right font-medium text-ink tabular-nums">
                    {usd(call.costUsd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <AdminEmpty hint={calls.ok ? t("noCalls") : t("unavailable")} />
      )}
    </AdminCard>
  );
}
