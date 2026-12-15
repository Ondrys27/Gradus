"use client";

import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export type CellMove = "up" | "down" | "enter";

type Props = {
  /** `<row id or "new">:<column>`, how the neighbours find this cell. */
  cellKey: string;
  value: string;
  label: string;
  placeholder?: string;
  disabled?: boolean;
  align?: "left" | "right";
  inputMode?: "text" | "decimal" | "numeric";
  list?: string;
  maxLength?: number;
  /** Returns false when the text is not acceptable: the cell goes back to its value. */
  onCommit: (text: string) => boolean;
  onMove: (move: CellMove) => void;
  /** Gets the text of a paste with several cells or lines; true = it took it over. */
  onPasteText: (text: string) => boolean;
};

/**
 * One cell of the price table: a plain input that saves when it is left or
 * on Enter, goes back on Esc, and lets the arrows and Enter walk the grid
 * like a spreadsheet.
 */
export function PriceCell({
  cellKey,
  value,
  label,
  placeholder,
  disabled,
  align = "left",
  inputMode,
  list,
  maxLength,
  onCommit,
  onMove,
  onPasteText,
}: Props) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const skipBlur = useRef(false);
  // Enter saves and moves on; the blur that follows must not save it again.
  const committed = useRef<string | null>(null);

  // What the database holds follows the cell unless it is being typed in.
  useEffect(() => {
    if (!focused || committed.current !== null) setText(value);
  }, [value, focused]);

  function commit() {
    if (text === value || text === committed.current) {
      setInvalid(false);
      return true;
    }
    committed.current = text;
    const ok = onCommit(text);
    setInvalid(!ok);
    if (!ok) setText(value);
    return ok;
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
      onMove("enter");
    } else if (event.key === "Escape") {
      event.preventDefault();
      skipBlur.current = true;
      setText(value);
      setInvalid(false);
      event.currentTarget.blur();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      commit();
      onMove(event.key === "ArrowDown" ? "down" : "up");
    }
  }

  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text/plain");
    if (/[\t\n]/.test(pasted.replace(/\r?\n$/, "")) && onPasteText(pasted)) event.preventDefault();
  }

  return (
    <input
      data-cell={cellKey}
      value={text}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={label}
      aria-invalid={invalid || undefined}
      inputMode={inputMode}
      list={list}
      maxLength={maxLength}
      autoComplete="off"
      onChange={(event) => {
        committed.current = null;
        setText(event.target.value);
      }}
      onFocus={(event) => {
        setFocused(true);
        committed.current = null;
        event.currentTarget.select();
      }}
      onBlur={() => {
        setFocused(false);
        if (skipBlur.current) {
          skipBlur.current = false;
          return;
        }
        commit();
      }}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      className={cn(
        "h-11 w-full min-w-0 rounded-md bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-muted/60 mouse:h-9",
        "hover:bg-surface-hover focus:bg-surface-hover focus:ring-2 focus:ring-violet/40 disabled:cursor-default disabled:hover:bg-transparent",
        "aria-invalid:ring-2 aria-invalid:ring-pink/60",
        align === "right" && "text-right tabular-nums",
      )}
    />
  );
}
