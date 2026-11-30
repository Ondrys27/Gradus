"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AI_MODELS, type AiModelKey } from "@/config/costs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CHAT_LIMITS, gradyChatFormSchema, type GradyChatForm } from "@/features/grady/chat-settings";
import { FILE_KINDS, type FileKind } from "@/features/grady/files";
import { AUTO, allowedChoices, type FeatureChoice } from "@/features/grady/model-settings";
import { saveChatModel, saveGradyChat, type ChatActionResult } from "../server/grady-chat-actions";

const selectClass =
  "h-11 w-full rounded-lg border border-line bg-canvas px-2 text-sm text-ink outline-none focus-visible:ring-3 focus-visible:ring-violet/40 disabled:opacity-60 mouse:h-9";

const modelName = (key: AiModelKey) => AI_MODELS.find((model) => model.key === key)?.name ?? key;

/**
 * AI and Grady → Chat (step 31.1): files in the chat, their limits, the
 * model of messages with a file and of the chat, the caps of a message and of
 * a conversation a day. A limited admin reads it; saving asks first.
 */
export function GradyChatSettingsForm({
  initial,
  chatModel,
  readOnly,
}: {
  initial: GradyChatForm;
  chatModel: FeatureChoice;
  readOnly: boolean;
}) {
  const t = useTranslations("admin.ai.chat");
  const router = useRouter();
  const [values, setValues] = useState<GradyChatForm>(initial);
  const [model, setModel] = useState<FeatureChoice>(chatModel);
  const [dayCap, setDayCap] = useState(
    initial.conversationDayCapUsd === null ? "" : String(initial.conversationDayCapUsd),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const disabled = readOnly || pending;

  const set = <K extends keyof GradyChatForm>(key: K, value: GradyChatForm[K]) => {
    setSaved(false);
    setValues((current) => ({ ...current, [key]: value }));
  };
  const toggleKind = (kind: FileKind, on: boolean) =>
    set(
      "fileKinds",
      on ? [...values.fileKinds, kind] : values.fileKinds.filter((item) => item !== kind),
    );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const form: GradyChatForm = {
      ...values,
      conversationDayCapUsd: dayCap.trim() === "" ? null : Number(dayCap.replace(",", ".")),
    };
    if (!gradyChatFormSchema.safeParse(form).success) {
      setProblem(t("invalid"));
      return;
    }
    if (!window.confirm(t("confirm"))) return;
    start(async () => {
      const failed = (): ChatActionResult => ({ ok: false, error: "failed" });
      const result = await saveGradyChat(form).catch(failed);
      const modelResult =
        result.ok && model !== chatModel ? await saveChatModel(model).catch(failed) : result;
      if (!result.ok || !modelResult.ok) {
        const error = !result.ok ? result.error : modelResult.ok ? "failed" : modelResult.error;
        setProblem(t(`errors.${error}`));
        return;
      }
      setProblem(null);
      setSaved(true);
      router.refresh();
    });
  };

  const numberField = (
    key: "maxPages" | "maxChars" | "maxFileMb" | "messageCapUsd",
    step: number,
  ) => (
    <label className="flex flex-col gap-1.5 text-sm text-ink-soft">
      {t(`fields.${key}`)}
      <Input
        type="number"
        inputMode="decimal"
        step={step}
        min={CHAT_LIMITS[key].min}
        max={CHAT_LIMITS[key].max}
        value={String(values[key])}
        disabled={disabled}
        onChange={(event) => set(key, Number(event.target.value))}
      />
      <span className="text-xs text-ink-muted">{t(`hints.${key}`)}</span>
    </label>
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5" data-testid="grady-chat-form">
      <div className="flex items-start justify-between gap-4 rounded-xl border border-line p-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="chat-attachments" className="text-sm font-medium text-ink">
            {t("fields.attachments")}
          </label>
          <p id="chat-attachments-hint" className="text-xs text-ink-soft">
            {t("hints.attachments")}
          </p>
        </div>
        <Switch
          id="chat-attachments"
          checked={values.attachments}
          disabled={disabled}
          aria-describedby="chat-attachments-hint"
          onCheckedChange={(checked) => set("attachments", checked)}
        />
      </div>

      <fieldset className="flex flex-col gap-2" disabled={disabled || !values.attachments}>
        <legend className="mb-1 text-sm font-medium text-ink">{t("fields.fileKinds")}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-3">
          {FILE_KINDS.map((kind) => (
            <label key={kind} className="flex items-center gap-2 text-sm text-ink">
              <Checkbox
                checked={values.fileKinds.includes(kind)}
                disabled={disabled || !values.attachments}
                onCheckedChange={(checked) => toggleKind(kind, checked === true)}
              />
              {t(`kinds.${kind}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {numberField("maxPages", 1)}
        {numberField("maxChars", 1000)}
        {numberField("maxFileMb", 1)}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm text-ink-soft">
          {t("fields.attachmentModel")}
          <select
            className={selectClass}
            value={values.attachmentModel}
            disabled={disabled}
            onChange={(event) => set("attachmentModel", event.target.value as AiModelKey)}
          >
            {AI_MODELS.map((item) => (
              <option key={item.key} value={item.key}>
                {item.name}
              </option>
            ))}
          </select>
          <span className="text-xs text-ink-muted">{t("hints.attachmentModel")}</span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-ink-soft">
          {t("fields.chatModel")}
          <select
            className={selectClass}
            value={model}
            disabled={disabled}
            onChange={(event) => {
              setSaved(false);
              setModel(event.target.value as FeatureChoice);
            }}
          >
            {allowedChoices("chat").map((choice) => (
              <option key={choice} value={choice}>
                {choice === AUTO ? t("auto") : modelName(choice)}
              </option>
            ))}
          </select>
          <span className="text-xs text-ink-muted">{t("hints.chatModel")}</span>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {numberField("messageCapUsd", 0.005)}
        <label className="flex flex-col gap-1.5 text-sm text-ink-soft">
          {t("fields.conversationDayCapUsd")}
          <Input
            type="number"
            inputMode="decimal"
            step={0.05}
            min={CHAT_LIMITS.conversationDayCapUsd.min}
            max={CHAT_LIMITS.conversationDayCapUsd.max}
            value={dayCap}
            placeholder={t("noCap")}
            disabled={disabled}
            onChange={(event) => {
              setSaved(false);
              setDayCap(event.target.value);
            }}
          />
          <span className="text-xs text-ink-muted">{t("hints.conversationDayCapUsd")}</span>
        </label>
      </div>

      {readOnly ? (
        <p className="text-xs text-ink-muted">{t("readOnly")}</p>
      ) : (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            {t("save")}
          </Button>
          {saved && <span className="text-sm text-green">{t("saved")}</span>}
        </div>
      )}
      {problem && <FormAlert>{problem}</FormAlert>}
    </form>
  );
}
