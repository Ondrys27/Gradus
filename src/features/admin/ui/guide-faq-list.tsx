"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  GlobeIcon,
  PlusIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormAlert } from "@/components/ui/form-alert";
import { Input, Textarea } from "@/components/ui/input";
import { StatusPill } from "@/components/ui/status-pill";
import { Switch } from "@/components/ui/switch";
import { GUIDE_ACTIONS, GUIDE_MAX_STEPS, type GuideAction } from "@/features/tutorial/guide/plan";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ADMIN_FORMAT_SETTINGS } from "../format-metric";
import {
  answerFromDraft,
  cachedShare,
  draftOf,
  FAQ_KINDS,
  isFrequent,
  type DraftError,
  type FaqDraft,
  type GuideFaqRow,
} from "../guide-faq";
import { deleteGuideFaq, saveGuideFaq } from "../server/guide-faq-actions";

type Control = { key: string; name: string };

const count = (value: number) => formatNumber(value, {}, ADMIN_FORMAT_SETTINGS);
const percent = (value: number) => formatNumber(value, { style: "percent", decimals: 0 }, ADMIN_FORMAT_SETTINGS);

const field =
  "h-11 rounded-lg border border-line bg-canvas px-2 text-sm text-ink outline-none focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-9";

/**
 * The questions to Grady's guide (32.3), most asked first: the question,
 * its section, how often it was asked in the period and how many of those
 * answers were free, the thumbs, and a mark when it is asked so often that
 * the place is probably unclear. A row opens the answer; the owner and a
 * full admin correct it, publish it in the help or delete it.
 */
export function GuideFaqList({
  rows,
  canEdit,
  sectionNames,
  sectionPaths,
  controls,
}: {
  rows: GuideFaqRow[];
  canEdit: boolean;
  sectionNames: Record<string, string>;
  sectionPaths: Record<string, string>;
  controls: Control[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="flex flex-col divide-y divide-line/60" data-testid="guide-faq-list">
      {rows.map((row) => (
        <FaqRow
          key={row.id}
          row={row}
          open={open === row.id}
          onToggle={() => setOpen((current) => (current === row.id ? null : row.id))}
          canEdit={canEdit}
          sectionName={sectionNames[row.section] ?? row.section}
          sectionPath={sectionPaths[row.section] ?? null}
          controls={controls}
        />
      ))}
    </ul>
  );
}

function FaqRow({
  row,
  open,
  onToggle,
  canEdit,
  sectionName,
  sectionPath,
  controls,
}: {
  row: GuideFaqRow;
  open: boolean;
  onToggle: () => void;
  canEdit: boolean;
  sectionName: string;
  sectionPath: string | null;
  controls: Control[];
}) {
  const t = useTranslations("admin.questions");
  const question = row.editedQuestion ?? row.question;
  return (
    <li className="py-2" data-testid="guide-faq-row" data-faq-id={row.id}>
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-violet/40"
        >
          <ChevronDownIcon
            aria-hidden
            className={cn("size-4 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none", open && "rotate-180")}
          />
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-ink">{question}</span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
              <span>{sectionName}</span>
              <span>· {row.locale.toUpperCase()}</span>
              {row.published && (
                <StatusPill tone="green">
                  <GlobeIcon aria-hidden className="size-3" />
                  {t("published")}
                </StatusPill>
              )}
              {row.editedAnswer && <StatusPill tone="violet">{t("edited")}</StatusPill>}
              {row.internalOnly && <StatusPill tone="neutral">{t("internalOnly")}</StatusPill>}
            </span>
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-6 text-sm tabular-nums text-ink-soft md:pl-0">
          {isFrequent(row) && (
            <span className="flex items-center gap-1.5" data-testid="guide-faq-frequent">
              <StatusPill tone="gold">
                <TriangleAlertIcon aria-hidden className="size-3" />
                {t("frequent")}
              </StatusPill>
              {sectionPath && (
                <Link href={sectionPath} target="_blank" className="text-xs text-violet underline-offset-4 hover:underline">
                  {t("openSection")}
                </Link>
              )}
            </span>
          )}
          <span title={t("askedTitle")}>{t("asked", { count: row.askedPeriod })}</span>
          <span title={t("cachedTitle")}>{t("cached", { share: percent(cachedShare(row)) })}</span>
          <span className="flex items-center gap-1" aria-label={t("thumbs", { up: row.helpful, down: row.unhelpful })}>
            <ThumbsUpIcon aria-hidden className="size-3.5 text-green" />
            {count(row.helpful)}
            <ThumbsDownIcon aria-hidden className="ml-1.5 size-3.5 text-pink" />
            {count(row.unhelpful)}
          </span>
        </div>
      </div>
      {open && <FaqDetail row={row} canEdit={canEdit} controls={controls} />}
    </li>
  );
}

function FaqDetail({ row, canEdit, controls }: { row: GuideFaqRow; canEdit: boolean; controls: Control[] }) {
  const t = useTranslations("admin.questions");
  const router = useRouter();
  const [draft, setDraft] = useState<FaqDraft>(() => draftOf(row));
  const [published, setPublished] = useState(row.published);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pending, start] = useTransition();
  const known = useMemo(() => new Set(controls.map((control) => control.key)), [controls]);
  const nameOf = useMemo(() => new Map(controls.map((control) => [control.key, control.name])), [controls]);
  const listId = `faq-controls-${row.id}`;
  const shown = row.editedAnswer ?? row.answer;

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setSaved(false);
      const result = await action().catch(() => ({ ok: false, error: "failed" }));
      if (!result.ok) return setError(t(`errors.${result.error === "forbidden" ? "forbidden" : result.error === "invalid" ? "invalid" : "failed"}`));
      setError(null);
      setSaved(true);
      router.refresh();
    });

  const save = (next: { draft: FaqDraft | null; published: boolean }) => {
    let question: string | null = null;
    let answer = null;
    if (next.draft) {
      const made = answerFromDraft(next.draft, row, known);
      if (!made.ok) return setError(t(`draftErrors.${made.error satisfies DraftError}`));
      question = made.question;
      answer = made.answer;
    }
    run(() => saveGuideFaq({ id: row.id, question, answer, published: next.published }));
  };

  if (!canEdit) {
    return (
      <div className="mt-2 flex flex-col gap-2 rounded-xl bg-canvas/50 p-4 text-sm" data-testid="guide-faq-detail">
        <p className="text-ink">{shown?.answer ?? "–"}</p>
        {(shown?.steps ?? []).length > 0 && (
          <ol className="list-decimal space-y-1 pl-5 text-ink-soft">
            {shown!.steps!.map((step, index) => (
              <li key={index}>
                {step.say ?? nameOf.get(step.key) ?? step.key}
                <span className="ml-2 font-mono text-xs text-ink-muted">{step.key}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    );
  }

  const setStep = (index: number, patch: Partial<FaqDraft["steps"][number]>) =>
    setDraft((current) => ({
      ...current,
      steps: current.steps.map((step, at) => (at === index ? { ...step, ...patch } : step)),
    }));
  const moveStep = (index: number, by: number) =>
    setDraft((current) => {
      const steps = [...current.steps];
      const [step] = steps.splice(index, 1);
      steps.splice(index + by, 0, step!);
      return { ...current, steps };
    });

  return (
    <form
      className="mt-2 flex flex-col gap-4 rounded-xl bg-canvas/50 p-4"
      data-testid="guide-faq-detail"
      onSubmit={(event) => {
        event.preventDefault();
        save({ draft, published });
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm text-ink-soft">
        {t("form.question")}
        <Input
          value={draft.question}
          maxLength={200}
          onChange={(event) => setDraft((current) => ({ ...current, question: event.target.value }))}
          data-testid="guide-faq-question"
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <label className="flex flex-col gap-1.5 text-sm text-ink-soft">
          {t("form.kind")}
          <select
            value={draft.kind}
            onChange={(event) => setDraft((current) => ({ ...current, kind: event.target.value as FaqDraft["kind"] }))}
            className={field}
          >
            {FAQ_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`kinds.${kind}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-ink-soft">
          {t("form.answer")}
          <Textarea
            value={draft.answer}
            rows={3}
            maxLength={600}
            onChange={(event) => setDraft((current) => ({ ...current, answer: event.target.value }))}
            data-testid="guide-faq-answer"
          />
        </label>
      </div>

      {draft.kind === "steps" && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm text-ink-soft">{t("form.steps")}</legend>
          <datalist id={listId}>
            {controls.map((control) => (
              <option key={control.key} value={control.key}>
                {control.name}
              </option>
            ))}
          </datalist>
          {draft.steps.map((step, index) => (
            <div key={index} className="grid gap-2 rounded-lg border border-line p-2 sm:grid-cols-[2rem_minmax(0,14rem)_8rem_minmax(0,1fr)_auto] sm:items-center">
              <span className="text-xs text-ink-muted">{index + 1}.</span>
              <input
                list={listId}
                value={step.key}
                aria-label={t("form.stepKey")}
                onChange={(event) => setStep(index, { key: event.target.value })}
                className={cn(field, "font-mono", !known.has(step.key) && "border-pink")}
              />
              <select
                value={step.action}
                aria-label={t("form.stepAction")}
                onChange={(event) => setStep(index, { action: event.target.value as GuideAction })}
                className={field}
              >
                {GUIDE_ACTIONS.map((action) => (
                  <option key={action} value={action}>
                    {t(`actions.${action}`)}
                  </option>
                ))}
              </select>
              <input
                value={step.say}
                maxLength={160}
                placeholder={nameOf.get(step.key) ?? ""}
                aria-label={t("form.stepSay")}
                onChange={(event) => setStep(index, { say: event.target.value })}
                className={field}
              />
              <span className="flex gap-1">
                <IconButton label={t("form.up")} disabled={index === 0} onClick={() => moveStep(index, -1)}>
                  <ArrowUpIcon aria-hidden className="size-4" />
                </IconButton>
                <IconButton label={t("form.down")} disabled={index === draft.steps.length - 1} onClick={() => moveStep(index, 1)}>
                  <ArrowDownIcon aria-hidden className="size-4" />
                </IconButton>
                <IconButton
                  label={t("form.removeStep")}
                  onClick={() => setDraft((current) => ({ ...current, steps: current.steps.filter((_, at) => at !== index) }))}
                >
                  <Trash2Icon aria-hidden className="size-4 text-destructive" />
                </IconButton>
              </span>
            </div>
          ))}
          {draft.steps.length < GUIDE_MAX_STEPS && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() =>
                setDraft((current) => ({ ...current, steps: [...current.steps, { key: "", action: "click", say: "" }] }))
              }
            >
              <PlusIcon aria-hidden data-icon="inline-start" />
              {t("form.addStep")}
            </Button>
          )}
        </fieldset>
      )}

      <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
        <Switch
          checked={published}
          disabled={pending}
          onCheckedChange={(next) => {
            setPublished(next);
            // Publishing alone changes nothing else of the entry.
            save({ draft: row.editedAnswer || row.editedQuestion ? draft : null, published: next });
          }}
          data-testid="guide-faq-publish"
        />
        {t("form.publish")}
      </label>
      <p className="-mt-3 text-xs text-ink-muted">{t("form.publishHint")}</p>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending} data-testid="guide-faq-save">
          {t("form.save")}
        </Button>
        {(row.editedAnswer || row.editedQuestion) && (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              setDraft(draftOf({ ...row, editedAnswer: null, editedQuestion: null }));
              save({ draft: null, published });
            }}
          >
            {t("form.restore")}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          className="ml-auto text-destructive"
          disabled={pending}
          onClick={() => setDeleting(true)}
          data-testid="guide-faq-delete"
        >
          <Trash2Icon aria-hidden data-icon="inline-start" />
          {t("form.delete")}
        </Button>
        {saved && (
          <span role="status" className="text-sm text-green">
            {t("form.saved")}
          </span>
        )}
      </div>
      {error && <FormAlert>{error}</FormAlert>}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t("deleteTitle")}
        description={t("deleteDescription")}
        confirmLabel={t("form.delete")}
        cancelLabel={t("form.cancel")}
        closeLabel={t("form.close")}
        pending={pending}
        onConfirm={() => {
          setDeleting(false);
          run(() => deleteGuideFaq(row.id));
        }}
      />
    </form>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-lg text-ink-soft outline-none hover:bg-surface-hover hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 disabled:opacity-40 mouse:size-8"
    >
      {children}
    </button>
  );
}
