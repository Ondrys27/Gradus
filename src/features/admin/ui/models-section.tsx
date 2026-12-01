import { getTranslations } from "next-intl/server";
import { AI_MODELS } from "@/config/costs";
import { ADMIN_FORMAT_SETTINGS } from "@/features/admin/format-metric";
import { compareCatalog } from "@/features/admin/server/ai-compare-data";
import { loadModelsOverview } from "@/features/admin/server/ai-models-data";
import { safe } from "@/features/admin/server/metrics-data";
import { lastSettingChange } from "@/features/admin/server/setting-change";
import { Show } from "@/features/admin/ui/admin-page";
import { AdminCard } from "@/features/admin/ui/blocks";
import { GradyModelsForm, ModelPriceList } from "@/features/admin/ui/grady-models-form";
import { SHOWN_FEATURES, toGradyModelsForm } from "@/features/grady/model-settings";
import { perThousandCalls } from "@/features/grady/model-usage";
import { formatNumber, formatUsd } from "@/lib/format";

/**
 * Modely AI (step 32.4, before a tab of AI and Grady): the model of every AI
 * job with its use and cost, the presets, economy mode and "Compare models".
 * Server components of the section's page.
 */

const count = (value: number | null) => formatNumber(value ?? 0, {}, ADMIN_FORMAT_SETTINGS);

/**
 * The model of each of Grady's jobs (step 27.3) with what it cost over 30
 * days and what it would cost elsewhere, the presets, economy mode and the
 * savings of the chat's automatic choice. Read fresh here; the app reads the
 * settings with a 30-second cache.
 */
export async function ModelsCard({ readOnly, canCompare }: { readOnly: boolean; canCompare: boolean }) {
  const [loaded, t, changed] = await Promise.all([
    safe("grady models", () => loadModelsOverview()),
    getTranslations("admin.ai.models"),
    lastSettingChange("grady_models"),
  ]);
  const percent = (share: number) =>
    formatNumber(share, { style: "percent" }, ADMIN_FORMAT_SETTINGS);
  return (
    <AdminCard title={t("title")} description={t("description")} id="modely">
      <Show loaded={loaded}>
        {({ settings, usage, economyByBudget, warnShare, recommendations, signals }) => {
          const routing = usage.routing;
          return (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5 text-sm" id="usporny-rezim">
                <p className="text-ink" data-testid="models-economy-status">
                  {economyByBudget
                    ? t("status.budget", { percent: percent(warnShare) })
                    : settings.economy
                      ? t("status.manual")
                      : t("status.off", { percent: percent(warnShare) })}
                </p>
                <p className="text-ink-soft" data-testid="models-total">
                  {t("total", {
                    calls: count(usage.total.calls),
                    cost: formatUsd(usage.total.costUsd, ADMIN_FORMAT_SETTINGS),
                  })}{" "}
                  {AI_MODELS.map((model) =>
                    t("totalOn", {
                      model: model.name,
                      cost: formatUsd(usage.total.estimates[model.key], ADMIN_FORMAT_SETTINGS),
                    }),
                  ).join(" · ")}
                </p>
                <p className="text-ink-soft" data-testid="models-routing">
                  {routing.calls > 0
                    ? t("routing", {
                        calls: count(routing.calls),
                        saved: formatUsd(routing.savedUsd, ADMIN_FORMAT_SETTINGS),
                        route: formatUsd(routing.routeCostUsd, ADMIN_FORMAT_SETTINGS),
                      })
                    : t("routingNone")}
                </p>
              </div>
              <GradyModelsForm
                saved={toGradyModelsForm(settings)}
                fromDefaults={settings.source === "default"}
                readOnly={readOnly}
                rows={SHOWN_FEATURES.map((feature) => {
                  const row = usage.features[feature];
                  return {
                    feature,
                    calls: row.calls,
                    costUsd: row.costUsd,
                    perThousandUsd: perThousandCalls(row),
                    estimates: row.estimates,
                  };
                })}
                recommendations={recommendations}
                signalsLoaded={signals !== null}
                compare={canCompare ? compareCatalog(usage, settings) : null}
              />
            </div>
          );
        }}
      </Show>
      {changed && <p className="text-xs text-ink-muted">{t("changedBy", changed)}</p>}
    </AdminCard>
  );
}

export async function ModelPriceCard() {
  const t = await getTranslations("admin.ai.models.prices");
  return (
    <AdminCard title={t("title")} description={t("description")} id="cenik-modelu">
      <ModelPriceList />
    </AdminCard>
  );
}

