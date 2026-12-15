"use client";

import { useState } from "react";
import { PencilIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { AvatarGroup } from "@/components/ui/avatar-group";
import { Button } from "@/components/ui/button";
import { GlowCard } from "@/components/ui/glow-card";
import { useWorkspace } from "@/features/account/workspace-queries";
import { useDealPeople, usePeopleLabel } from "@/features/pipeline/deal-people";
import { AssignDialog, type AssignMode } from "./assign-dialog";
import { useAssignContacts, useContactPeople } from "./queries";

/**
 * "Owner" and "Assigned" of one contact (36.1) with the shared faces of
 * 33.2; the owner of the company changes them here. Hidden until the
 * database knows owners (before the migration of 36.1).
 */
export function ContactPeopleCard({ contactId }: { contactId: string }) {
  const t = useTranslations("contacts.people");
  const workspace = useWorkspace();
  const people = useContactPeople(contactId).data;
  const assign = useAssignContacts();
  const [mode, setMode] = useState<AssignMode | null>(null);
  const ownerFaces = useDealPeople(people ? [people.ownerId] : []);
  const assigneeFaces = useDealPeople(people?.assigneeIds ?? []);
  const label = usePeopleLabel();
  const canChange = workspace.role === "owner" && !workspace.readOnly && !workspace.preview;

  if (!people) return null;

  async function confirm(chosen: string[] | null) {
    if (!people || !mode) return;
    try {
      if (mode === "owner") {
        const ownerId = chosen?.[0];
        if (ownerId && ownerId !== people.ownerId) {
          await assign.mutateAsync({
            action: { kind: "owner", ownerId },
            contactIds: [contactId],
            where: "detail",
          });
        }
      } else {
        const next = chosen ?? [];
        const added = next.filter((id) => !people.assigneeIds.includes(id));
        const removed = people.assigneeIds.filter((id) => !next.includes(id));
        if (added.length) {
          await assign.mutateAsync({
            action: { kind: "assign", people: added },
            contactIds: [contactId],
            where: "detail",
          });
        }
        if (removed.length) {
          await assign.mutateAsync({
            action: { kind: "unassign", people: removed },
            contactIds: [contactId],
            where: "detail",
          });
        }
      }
      setMode(null);
    } catch {
      // The dialog says it failed.
    }
  }

  return (
    <GlowCard interactive={false} className="flex flex-col gap-3" data-testid="contact-people">
      <Row
        title={t("owner")}
        change={canChange ? () => setMode("owner") : undefined}
        changeLabel={t("changeOwner")}
      >
        <AvatarGroup
          people={ownerFaces}
          size="sm"
          layout="row"
          label={t("ownerLabel", { name: label([people.ownerId]) })}
          title={t("owner")}
        />
        <span className="truncate text-sm text-ink">{label([people.ownerId])}</span>
      </Row>
      <Row
        title={t("assigned")}
        change={canChange ? () => setMode("assign") : undefined}
        changeLabel={t("changeAssigned")}
      >
        {people.assigneeIds.length ? (
          <>
            <AvatarGroup
              people={assigneeFaces}
              size="sm"
              label={t("assignedLabel", { people: label(people.assigneeIds) })}
              title={t("assigned")}
              testId="contact-assignees"
            />
            <span className="truncate text-sm text-ink">{label(people.assigneeIds)}</span>
          </>
        ) : (
          <span className="text-sm text-ink-muted">{t("nobody")}</span>
        )}
      </Row>
      <AssignDialog
        open={mode !== null}
        onOpenChange={(open) => {
          if (!open) setMode(null);
        }}
        mode={mode ?? "assign"}
        count={1}
        initial={mode === "owner" ? [people.ownerId] : people.assigneeIds}
        allowEmpty={mode === "assign"}
        pending={assign.isPending}
        failed={assign.isError}
        onConfirm={(chosen) => void confirm(chosen)}
      />
    </GlowCard>
  );
}

function Row({
  title,
  change,
  changeLabel,
  children,
}: {
  title: string;
  change?: () => void;
  changeLabel: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <h2 className="micro-label">{title}</h2>
      <div className="flex min-h-9 items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
        {change && (
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={changeLabel}
            title={changeLabel}
            onClick={change}
          >
            <PencilIcon aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}
