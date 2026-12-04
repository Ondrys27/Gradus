"use client";

import { PowerOffIcon, SparklesIcon, WavesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMotionSetting } from "@/features/appearance/motion-setting";
import { MOTION_LEVELS, type MotionLevel } from "@/lib/motion-preference";
import { ChoiceGrid, ChoiceTile } from "./ui";

const ICONS = { full: SparklesIcon, reduced: WavesIcon, off: PowerOffIcon } as const;

/**
 * Settings → Appearance → Motion (35.2): Full · Subtle · Off. Replaces the
 * switch "Animations"; the choice is applied to the page at once.
 */
export function MotionChoice() {
  const t = useTranslations("settings.gameplay");
  const { level, setLevel } = useMotionSetting();
  return (
    <ChoiceGrid id="settings-animations" label={t("motion")} columns={3}>
      {MOTION_LEVELS.map((option: MotionLevel) => {
        const Icon = ICONS[option];
        return (
          <ChoiceTile
            key={option}
            id={`settings-motion-${option}`}
            checked={level === option}
            onSelect={() => setLevel(option)}
            icon={<Icon aria-hidden className="size-4" />}
            title={t(`motionLevels.${option}`)}
            description={t(`motionLevels.${option}Hint`)}
          />
        );
      })}
    </ChoiceGrid>
  );
}
