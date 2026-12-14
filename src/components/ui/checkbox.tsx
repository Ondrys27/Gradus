"use client";

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        // The ::after expands the touch target to 46 px without changing the visual size.
        // The box presses a little under the finger; the tick draws itself (data-check-draw, globals.css).
        "relative grid size-5.5 shrink-0 cursor-pointer place-items-center rounded-md border-2 border-line-strong bg-canvas-deep transition-[color,background-color,border-color,transform] duration-(--motion-fast) outline-none after:absolute after:-inset-3 after:content-[''] active:scale-90 motion-reduce:active:scale-100",
        "focus-visible:ring-3 focus-visible:ring-violet/30 data-checked:border-teal data-checked:bg-teal data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator data-check-draw="" className="text-canvas data-unchecked:hidden">
        <CheckIcon className="size-3.5" strokeWidth={3.5} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
