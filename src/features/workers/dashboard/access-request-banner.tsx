"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon, KeyRoundIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { useSession } from "@/features/account/queries";
import { track } from "@/lib/analytics/client";
import { createClient } from "@/lib/supabase/client";
import { sectionNavKey } from "../access-summary";
import { isRequestableSection, type RequestableSection } from "../access-request/sections";
import { sectionMode, type AccessValue } from "../data-scope";
import { workerKeys } from "../queries";
import type { DashboardWorker } from "./types";

/**
 * "Honza asks for Milestones · Allow" (32.1): the owner came from the bell
 * with the section the person asked for. One click opens all of it
 * (section_access_approve: every right, no narrower scope) and tells them.
 */
export function AccessRequestBanner({
  worker,
  section,
  value,
}: {
  worker: DashboardWorker;
  section: string;
  value: AccessValue;
}) {
  const t = useTranslations("workers.accessRequest");
  const tNav = useTranslations("nav");
  const tPermissions = useTranslations("workers.permissions");
  const { user } = useSession();
  const queryClient = useQueryClient();
  const [state, setState] = useState<"idle" | "saving" | "done" | "failed">("idle");
  if (!isRequestableSection(section)) return null;
  const requested: RequestableSection = section;
  const granted = sectionMode(value, requested) === "all";
  if (granted && state !== "done") return null;
  const name =
    section === "invoices"
      ? tPermissions("sections.invoices")
      : tNav(sectionNavKey(section) as "dashboard");
  const who = worker.firstName?.trim() || worker.name;

  async function allow() {
    setState("saving");
    const { error } = await createClient().rpc("section_access_approve", {
      _worker: worker.id,
      _section: requested,
    });
    if (error) {
      setState("failed");
      return;
    }
    setState("done");
    track("section_access_approved", { section: requested });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: workerKeys.permissions(user.id, worker.id) }),
      queryClient.invalidateQueries({ queryKey: workerKeys.scope(user.id, worker.id) }),
    ]);
  }

  return (
    <div
      className="flex flex-col gap-3 rounded-2xl border border-gold/40 bg-gold/10 p-4 sm:flex-row sm:items-center"
      data-testid="access-request"
    >
      <KeyRoundIcon aria-hidden className="size-5 shrink-0 text-gold" />
      <p className="min-w-0 flex-1 text-sm text-ink">
        {state === "done" ? t("allowed", { name: who, section: name }) : t("asks", { name: who, section: name })}
      </p>
      {state !== "done" ? (
        <Button
          type="button"
          data-testid="access-request-allow"
          disabled={state === "saving"}
          onClick={() => void allow()}
        >
          <CheckIcon aria-hidden data-icon="inline-start" />
          {t("allow")}
        </Button>
      ) : null}
      {state === "failed" && <FormAlert>{t("allowFailed")}</FormAlert>}
    </div>
  );
}
