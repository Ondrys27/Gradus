"use client";

import { useState, type FormEvent, type RefObject } from "react";
import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { RewardPriceField, useRewardPrice } from "@/features/workers/rewards/reward-price-field";
import { cn } from "@/lib/utils";
import { AssigneePicker, useAssignee } from "./assignee-picker";
import { useCreateTask } from "./queries";
import { DESCRIPTION_MAX, TITLE_MAX } from "./schemas";
import { buildTree, flattenTree, MAX_TASK_LEVELS } from "./task-tree";
import type { Task } from "./types";

/**
 * The quick add under the tasks of a milestone (34.1): a name and Enter, as
 * before; "More" opens the same fields Grady and the connector take for a new
 * task: description, due date, who works on it, under which task, reward.
 * A subtask works for whoever works on its parent unless someone is chosen.
 */
export function QuickAddTask({
  milestoneId,
  tasks,
  inputRef,
  onError,
}: {
  milestoneId: string;
  tasks: Task[];
  inputRef: RefObject<HTMLInputElement | null>;
  onError: (cause: unknown) => void;
}) {
  const t = useTranslations("milestones.tasks");
  const tq = useTranslations("milestones.quickAdd");
  const create = useCreateTask(milestoneId);
  const [title, setTitle] = useState("");
  const [more, setMore] = useState(false);
  const [description, setDescription] = useState("");
  const [due, setDue] = useState<string | null>(null);
  /** undefined = not chosen (a subtask inherits its parent's). */
  const [assignee, setAssignee] = useState<string | null | undefined>(undefined);
  const [parentId, setParentId] = useState<string>("");
  const [formKey, setFormKey] = useState(0);
  const price = useRewardPrice({ kind: "task" }, null);
  const chosen = useAssignee(assignee ?? null);
  // A parent at the deepest level would put the new task too deep.
  const parents = flattenTree(buildTree(tasks), new Set()).filter(
    (row) => row.depth < MAX_TASK_LEVELS - 1,
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    const name = title.trim().slice(0, TITLE_MAX);
    if (!name || price.invalid) return;
    setTitle("");
    inputRef.current?.focus();
    const input = {
      title: name,
      description: more ? description.trim().slice(0, DESCRIPTION_MAX) : "",
      status: "todo" as const,
      due_date: more ? due : null,
      ...(more && assignee !== undefined ? { assignee_id: assignee } : {}),
    };
    try {
      const row = await create.mutateAsync({ parentId: more && parentId ? parentId : null, input });
      if (more) {
        await price.commit("task", row.id);
        setDescription("");
        setDue(null);
        setAssignee(undefined);
        setParentId("");
        setFormKey((key) => key + 1);
      }
    } catch (cause) {
      onError(cause);
    }
  }

  return (
    <form onSubmit={submit} data-tutorial="task-add" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Input
          ref={inputRef}
          value={title}
          maxLength={TITLE_MAX}
          aria-label={t("addLabel")}
          placeholder={t("addPlaceholder")}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={more}
          onClick={() => setMore((value) => !value)}
          data-testid="quick-add-more"
          className="h-11 shrink-0 rounded-xl px-3 mouse:h-9"
        >
          {tq("more")}
          <ChevronDownIcon
            aria-hidden
            data-icon="inline-end"
            className={cn("transition-transform motion-reduce:transition-none", more && "rotate-180")}
          />
        </Button>
        <Button type="submit" size="icon" variant="outline" aria-label={t("addButton")}>
          <PlusIcon aria-hidden />
        </Button>
      </div>

      {more && (
        <div key={formKey} className="grid gap-3 rounded-2xl border border-line p-3 sm:grid-cols-2" data-testid="quick-add-fields">
          <FormField id="quick-add-description" label={t("form.description")} className="sm:col-span-2">
            <Textarea
              id="quick-add-description"
              value={description}
              maxLength={DESCRIPTION_MAX}
              rows={2}
              onChange={(event) => setDescription(event.target.value)}
            />
          </FormField>
          <FormField id="quick-add-due" label={t("form.dueDate")}>
            <DatePicker
              id="quick-add-due"
              value={due}
              onValueChange={setDue}
              placeholder={t("form.dueDatePlaceholder")}
            />
          </FormField>
          <FormField id="quick-add-parent" label={tq("parent")}>
            <select
              id="quick-add-parent"
              className="field cursor-pointer"
              value={parentId}
              onChange={(event) => setParentId(event.target.value)}
            >
              <option value="">{tq("topLevel")}</option>
              {parents.map((row) => (
                <option key={row.task.id} value={row.task.id}>
                  {`${"  ".repeat(row.depth)}${row.task.title}`}
                </option>
              ))}
            </select>
          </FormField>
          <div className="flex min-h-11 items-center gap-2 sm:col-span-2">
            <span className="text-sm font-medium text-ink-soft">{tq("assignee")}</span>
            <AssigneePicker
              assigneeId={assignee ?? null}
              label={title || tq("newTask")}
              onChange={(userId) => setAssignee(userId)}
            />
            <span className="text-sm text-ink-muted">
              {assignee === undefined
                ? parentId
                  ? tq("inherits")
                  : tq("nobody")
                : (chosen?.name ?? tq("nobody"))}
            </span>
          </div>
          <div className="sm:col-span-2">
            <RewardPriceField state={price} id="quick-add-reward" />
          </div>
        </div>
      )}
    </form>
  );
}
