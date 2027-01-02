"use client";

import { BotIcon, BotOffIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { AI_CLIENT_KEYS, type AiChoiceKey, type AiClientKey } from "./client-keys";

/** The glyph of a tile: a monogram in the app's tones, never the other brand's logo. */
const TONES: Record<AiClientKey, string> = {
  claude: "from-gold/30 to-orange/20 text-gold",
  chatgpt: "from-green/30 to-teal/20 text-green",
  mistral: "from-orange/30 to-pink/20 text-orange",
  cursor: "from-violet/30 to-teal/20 text-violet",
};

/** Which tiles carry a small note (a plan, a device). */
const CHIPS: Partial<Record<AiClientKey, "plan" | "desktop">> = { chatgpt: "plan", cursor: "desktop" };

/**
 * "Which AI do you use?" (38.2): the services with a verified guide as tiles,
 * then "Another" and "I don't use an AI". One click picks.
 */
export function ClientTiles({
  onPick,
  className,
}: {
  onPick: (choice: AiChoiceKey) => void;
  className?: string;
}) {
  const t = useTranslations("mcp.connect.pick");
  const tClients = useTranslations("mcp.clients");
  return (
    <div role="list" data-stagger="" className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3", className)}>
      {AI_CLIENT_KEYS.map((key) => {
        const chip = CHIPS[key];
        return (
          <Tile key={key} value={key} onPick={onPick}>
            <span
              aria-hidden
              className={cn(
                "grid size-10 place-items-center rounded-xl bg-linear-to-br text-lg font-bold",
                TONES[key],
              )}
            >
              {tClients(`${key}.name`).slice(0, 1)}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-ink">
                {tClients(`${key}.name`)}
                {chip && (
                  <span className="rounded-full border border-line px-1.5 py-0.5 text-[10px] font-normal text-ink-muted">
                    {t(`chips.${chip}`)}
                  </span>
                )}
              </span>
              <span className="text-xs text-ink-muted">{tClients(`${key}.tagline`)}</span>
            </span>
          </Tile>
        );
      })}
      <Tile value="other" onPick={onPick}>
        <span
          aria-hidden
          className="grid size-10 place-items-center rounded-xl border border-dashed border-line-strong text-ink-soft"
        >
          <BotIcon className="size-5" />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-semibold text-ink">{t("other.title")}</span>
          <span className="text-xs text-ink-muted">{t("other.text")}</span>
        </span>
      </Tile>
      <Tile value="none" onPick={onPick} quiet className="col-span-2 sm:col-span-3">
        <span aria-hidden className="grid size-10 place-items-center rounded-xl text-ink-muted">
          <BotOffIcon className="size-5" />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium text-ink-soft">{t("none.title")}</span>
          <span className="text-xs text-ink-muted">{t("none.text", { appName: APP_NAME })}</span>
        </span>
      </Tile>
    </div>
  );
}

function Tile({
  value,
  onPick,
  quiet,
  className,
  children,
}: {
  value: AiChoiceKey;
  onPick: (choice: AiChoiceKey) => void;
  quiet?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="listitem" className={cn("flex", className)}>
      <button
        type="button"
        data-ai-client={value}
        onClick={() => onPick(value)}
        className={cn(
          "relative flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left outline-none transition-[transform,border-color,background-color] duration-(--motion-fast) active:scale-[0.98] focus-visible:ring-3 focus-visible:ring-violet/40",
          quiet
            ? "border-transparent bg-transparent hover:bg-canvas-deep/60"
            : "border-line bg-canvas-deep/60 hover:-translate-y-0.5 hover:border-violet/50",
          value !== "none" && value !== "other" && "flex-col items-start sm:flex-row sm:items-center",
        )}
      >
        {children}
      </button>
    </div>
  );
}

