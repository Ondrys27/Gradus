"use client";

import { useState } from "react";
import { UserPlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { GlowCard } from "@/components/ui/glow-card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useWorkspace } from "@/features/account/workspace-queries";
import { track } from "@/lib/analytics/client";
import { formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { useContactTables } from "../queries";
import { NEXT_LIMIT } from "./ops";
import { useAssignNext, useRefillSetting, useSaveRefill, useWorkerContacts } from "./queries";

const DEFAULT_BATCH = 15;

function clampCount(text: string): number {
  const value = Math.round(Number(text));
  return Number.isFinite(value) ? Math.max(1, Math.min(NEXT_LIMIT, value)) : DEFAULT_BATCH;
}

/**
 * A person's contacts in the company (36.1, the owner's view of a worker):
 * how many they own and have given, "Give N more unreached" from a table
 * (contacts nobody has yet) and, off by default, "Keep N contacts of table X"
 * topped up by the database whenever they move one out.
 */
export function WorkerContactsCard({ workerId, account }: { workerId: string; account: string }) {
  const t = useTranslations("contacts.company");
  const settings = useFormatSettings();
  const workspace = useWorkspace();
  const tables = useContactTables().data ?? [];
  const stats = useWorkerContacts(account).data;
  const refill = useRefillSetting(workerId).data;
  const saveRefill = useSaveRefill(workerId);
  const next = useAssignNext();
  const unreached = tables.find((table) => table.system_key === "unreached")?.id ?? tables[0]?.id ?? "";
  const [tableId, setTableId] = useState<string | null>(null);
  const [count, setCount] = useState(String(DEFAULT_BATCH));
  const [given, setGiven] = useState<number | null>(null);
  const chosenTable = tableId ?? unreached;
  const show = (value: number) => formatNumber(value, {}, settings);

  // Before the migration of 36.1 nothing here can work: the card stays away.
  if (!stats || refill === null || refill === undefined || !tables.length) return null;
  const readOnly = workspace.readOnly;
  const refillOn = Boolean(refill.tableId && refill.target);
  const items = tables.map((table) => ({ value: table.id, label: table.name }));

  function saveRefillValue(on: boolean, table: string, target: number) {
    saveRefill.mutate({ tableId: on ? table : null, target: on ? target : null });
    track("worker_contact_refill_saved", { on, target: on ? target : 0 });
  }

  return (
    <GlowCard interactive={false} className="flex flex-col gap-4" data-testid="worker-contacts">
      <div className="flex flex-col gap-1">
        <h2 className="micro-label">{t("title")}</h2>
        <p className="text-sm text-ink-soft">
          {t("stats", { owned: show(stats.owned), given: show(stats.given) })}
        </p>
      </div>

      {!readOnly && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
            <span>{t("nextBefore")}</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={NEXT_LIMIT}
              value={count}
              aria-label={t("countLabel")}
              className="w-20"
              onChange={(event) => setCount(event.target.value)}
            />
            <span>{t("nextFrom")}</span>
            <Select
              value={chosenTable}
              items={items}
              onValueChange={(value) => typeof value === "string" && setTableId(value)}
            >
              <SelectTrigger aria-label={t("tableLabel")} className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            size="sm"
            className="self-start"
            disabled={!chosenTable || next.isPending}
            data-testid="worker-contacts-next"
            onClick={() =>
              next.mutate(
                { person: account, tableId: chosenTable, count: clampCount(count) },
                { onSuccess: (added) => setGiven(added) },
              )
            }
          >
            <UserPlusIcon aria-hidden data-icon="inline-start" />
            {t("next", { count: clampCount(count) })}
          </Button>
          {given !== null && (
            <p role="status" className="text-sm text-green">
              {given > 0 ? t("given", { count: given, shown: show(given) }) : t("noneLeft")}
            </p>
          )}
          {next.isError && <FormAlert>{t("failed")}</FormAlert>}
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm text-ink mouse:min-h-9">
          <span>{t("refill")}</span>
          <Switch
            checked={refillOn}
            disabled={readOnly || saveRefill.isPending}
            data-testid="worker-contacts-refill"
            onCheckedChange={(on) =>
              saveRefillValue(on, refill.tableId ?? chosenTable, refill.target ?? clampCount(count))
            }
          />
        </label>
        {refillOn && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
            <span>{t("refillBefore")}</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={NEXT_LIMIT}
              defaultValue={refill.target ?? DEFAULT_BATCH}
              aria-label={t("countLabel")}
              className="w-20"
              disabled={readOnly}
              onBlur={(event) => {
                const value = clampCount(event.target.value);
                if (value !== refill.target) saveRefillValue(true, refill.tableId!, value);
              }}
            />
            <span>{t("refillFrom")}</span>
            <Select
              value={refill.tableId ?? ""}
              items={items}
              disabled={readOnly}
              onValueChange={(value) =>
                typeof value === "string" && saveRefillValue(true, value, refill.target ?? DEFAULT_BATCH)
              }
            >
              <SelectTrigger aria-label={t("tableLabel")} className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <p className="text-xs text-ink-muted">{t("refillHint")}</p>
        {saveRefill.isError && <FormAlert>{t("failed")}</FormAlert>}
      </div>
    </GlowCard>
  );
}
