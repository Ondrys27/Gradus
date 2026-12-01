"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Trash2Icon } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormAlert } from "@/components/ui/form-alert";
import { Switch } from "@/components/ui/switch";
import { revokeTrustedDevice, setTrustedDevices, type SecurityResult } from "../server/security-actions";

const problemKey = (result: SecurityResult) => (result.ok ? null : result.error);

/** The owner's switch of trusted devices (step 32.4); off asks first, it removes every device. */
export function TrustedDevicesSwitch({ enabled, readOnly }: { enabled: boolean; readOnly: boolean }) {
  const t = useTranslations("admin.security");
  const router = useRouter();
  const [value, setValue] = useState(enabled);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const save = (next: boolean) => {
    setProblem(null);
    setValue(next);
    startTransition(async () => {
      const result = await setTrustedDevices(next).catch(() => ({ ok: false, error: "failed" }) as const);
      setAsking(false);
      if (!result.ok) {
        setValue(!next);
        setProblem(problemKey(result));
        return;
      }
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <label className="flex min-h-11 items-center justify-between gap-4">
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold text-ink">{t("switch")}</span>
          <span className="text-sm text-ink-soft">{value ? t("on") : t("off")}</span>
        </span>
        <Switch
          checked={value}
          disabled={readOnly || pending}
          aria-label={t("switch")}
          data-testid="trusted-devices-switch"
          onCheckedChange={(next) => (next ? save(true) : setAsking(true))}
        />
      </label>
      {readOnly && <p className="text-xs text-ink-muted">{t("ownerOnly")}</p>}
      {problem && <FormAlert>{t(`errors.${problem}`)}</FormAlert>}
      {asking && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAsking(false)}
          title={t("offTitle")}
          description={t("offDescription")}
          confirmLabel={t("offConfirm")}
          cancelLabel={t("cancel")}
          closeLabel={t("cancel")}
          pending={pending}
          onConfirm={() => save(false)}
        />
      )}
    </div>
  );
}

/** Remove one trusted device: its next request asks for the code again. */
export function RevokeDeviceButton({ id, label }: { id: string; label: string }) {
  const t = useTranslations("admin.security");
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <button
        type="button"
        onClick={() => setAsking(true)}
        aria-label={t("remove", { device: label })}
        title={t("remove", { device: label })}
        data-testid="trusted-device-remove"
        className="inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-destructive outline-none hover:bg-destructive/10 focus-visible:ring-3 focus-visible:ring-destructive/40 mouse:h-8"
      >
        <Trash2Icon aria-hidden className="size-4" />
        <span>{t("removeShort")}</span>
      </button>
      {asking && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAsking(false)}
          title={t("removeTitle")}
          description={t("removeDescription", { device: label })}
          confirmLabel={t("removeConfirm")}
          cancelLabel={t("cancel")}
          closeLabel={t("cancel")}
          pending={pending}
          error={problem ? t(`errors.${problem}`) : undefined}
          onConfirm={() =>
            startTransition(async () => {
              const result = await revokeTrustedDevice(id).catch(() => ({ ok: false, error: "failed" }) as const);
              if (!result.ok) return setProblem(problemKey(result));
              setAsking(false);
              router.refresh();
            })
          }
        />
      )}
    </>
  );
}
