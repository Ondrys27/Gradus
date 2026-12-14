import type { ComponentProps, CSSProperties, ElementType, ReactNode } from "react";
import { STAGGER, wordStepMs } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * The assembly of a page (35.2): content replaces the skeleton by fading in
 * where it stands, risen a few pixels, group after group in reading order.
 * All of it is CSS on data attributes (globals.css → Motion), so nothing waits
 * for JavaScript, a server-rendered first paint included, and the level the
 * person chose (<html data-motion>) applies without a re-render.
 *
 *  - <Stagger>: its direct children take their turns, --motion-step apart;
 *    from the eighth on they arrive together. Rows of a list, the tiles of a
 *    row of widgets, the faces of a group.
 *  - <Reveal index>: one element, with its turn given by hand (a card that is
 *    not a sibling of the others).
 *  - <RevealWords>: the words of the main title, one after another, all within
 *    300 ms. Only the skeleton's title uses it: the page's own title then
 *    stands already written and does not move again.
 */

type StaggerProps<T extends ElementType> = {
  as?: T;
  className?: string;
  children: ReactNode;
} & Omit<ComponentProps<T>, "as" | "className" | "children">;

export function Stagger<T extends ElementType = "div">({ as, className, children, ...rest }: StaggerProps<T>) {
  const Tag = (as ?? "div") as ElementType;
  return (
    <Tag data-stagger="" className={className} {...rest}>
      {children}
    </Tag>
  );
}

/** A child of <Stagger>; kept for its callers, a plain box otherwise. */
export function StaggerItem({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={className}>{children}</div>;
}

export function Reveal<T extends ElementType = "div">({
  as,
  index = 0,
  className,
  style,
  children,
  ...rest
}: StaggerProps<T> & { index?: number; style?: CSSProperties }) {
  const Tag = (as ?? "div") as ElementType;
  const turn = Math.min(Math.max(index, 0), STAGGER.max - 1);
  return (
    <Tag
      data-reveal=""
      className={className}
      style={turn ? ({ ...style, "--reveal-i": turn } as CSSProperties) : style}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/** The words of `text`, each in its own span with its turn. */
export function RevealWords({ text, className }: { text: string; className?: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  const step = wordStepMs(words.length);
  return (
    <span
      data-words=""
      className={cn("inline", className)}
      style={{ "--word-step": `${step}ms` } as CSSProperties}
    >
      {words.map((word, index) => (
        <span key={`${index}-${word}`} style={{ "--word-i": index } as CSSProperties}>
          {word}
          {index < words.length - 1 ? " " : null}
        </span>
      ))}
    </span>
  );
}
