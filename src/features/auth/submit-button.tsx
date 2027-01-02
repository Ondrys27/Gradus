"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { LoaderCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { webButtonClass } from "@/features/marketing/web";
import { cn } from "@/lib/utils";

/** Submit for server-action forms: disabled with a spinner while the action runs. */
export function SubmitButton({
  children,
  className,
  variant,
  look = "app",
}: {
  children: ReactNode;
  className?: string;
  variant?: "outline";
  /** "web" is the website's button (the sign-in pages). */
  look?: "app" | "web";
}) {
  const { pending } = useFormStatus();
  if (look === "web") {
    return (
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className={cn(
          webButtonClass(),
          "cursor-pointer gap-2 disabled:pointer-events-none disabled:opacity-60",
          variant === "outline" && "bg-surface text-ink",
          className,
        )}
      >
        {pending && (
          <LoaderCircleIcon aria-hidden className="size-5 animate-spin motion-reduce:animate-none" />
        )}
        {children}
      </button>
    );
  }
  return (
    <Button
      type="submit"
      size="lg"
      variant={variant}
      disabled={pending}
      aria-busy={pending}
      className={className}
    >
      {pending && (
        <LoaderCircleIcon aria-hidden className="animate-spin motion-reduce:animate-none" />
      )}
      {children}
    </Button>
  );
}
