"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** The server address with Copy, the one thing to paste into the AI (28.8). */
export function AddressCopy({
  serverUrl,
  className,
  onCopy,
}: {
  serverUrl: string;
  className?: string;
  onCopy?: () => void;
}) {
  const t = useTranslations("mcp.settings");
  const [copied, setCopied] = useState(false);
  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row", className)}>
      <Input
        readOnly
        data-tutorial="apps-server-address"
        value={serverUrl}
        aria-label={t("addressTitle")}
        className="font-mono text-sm"
        onFocus={(event) => event.target.select()}
      />
      <Button
        variant="secondary"
        data-tutorial="apps-copy-address"
        disabled={!serverUrl}
        onClick={() => {
          onCopy?.();
          void navigator.clipboard?.writeText(serverUrl).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          });
        }}
      >
        {copied ? (
          <CheckIcon aria-hidden data-icon="inline-start" />
        ) : (
          <CopyIcon aria-hidden data-icon="inline-start" />
        )}
        {copied ? t("copied") : t("copy")}
      </Button>
    </div>
  );
}
