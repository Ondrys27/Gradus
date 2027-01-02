import Image from "next/image";
import { cn } from "@/lib/utils";
import {
  MOBILE_SCREENSHOT_HEIGHT,
  MOBILE_SCREENSHOT_WIDTH,
  SCREENSHOT_HEIGHT,
  SCREENSHOT_WIDTH,
  screenshotSrc,
  type MobileScreenshotName,
  type ScreenshotName,
} from "./screenshots";

/**
 * A screenshot of the app in the website's frame: an ink border with a hard
 * shadow, the picture inside. Phones get their own, taller shot. Sizes are
 * fixed, so the page never moves when the picture arrives; a plain stand-in
 * of the same size fills in until /public/screenshots has the file.
 */
export function Screenshot({
  name,
  mobileName,
  alt,
  priority = false,
  sizes,
}: {
  name: ScreenshotName;
  mobileName: MobileScreenshotName;
  alt: string;
  priority?: boolean;
  sizes: string;
}) {
  const desktop = screenshotSrc(name);
  const mobile = screenshotSrc(mobileName);
  const frame =
    "overflow-hidden rounded-[1.25rem] border-[3px] border-ink bg-ink shadow-[10px_10px_0_0_var(--color-ink)] sm:rounded-[1.75rem] sm:border-4";
  return (
    <>
      <div className={cn(frame, "hidden p-1.5 sm:block sm:p-2.5")}>
        <div
          className="overflow-hidden rounded-[0.875rem] bg-canvas-deep sm:rounded-[1.125rem]"
          style={{ aspectRatio: `${SCREENSHOT_WIDTH} / ${SCREENSHOT_HEIGHT}` }}
        >
          {desktop ? (
            <Image
              src={desktop}
              alt={alt}
              width={SCREENSHOT_WIDTH}
              height={SCREENSHOT_HEIGHT}
              sizes={sizes}
              priority={priority}
              className="block h-auto w-full"
            />
          ) : (
            <Placeholder label={alt} />
          )}
        </div>
      </div>
      <div className={cn(frame, "mx-auto w-[min(76vw,300px)] p-1.5 sm:hidden")}>
        <div
          className="overflow-hidden rounded-[0.875rem] bg-canvas-deep"
          style={{ aspectRatio: `${MOBILE_SCREENSHOT_WIDTH} / ${MOBILE_SCREENSHOT_HEIGHT}` }}
        >
          {mobile ? (
            <Image
              src={mobile}
              alt={alt}
              width={MOBILE_SCREENSHOT_WIDTH}
              height={MOBILE_SCREENSHOT_HEIGHT}
              sizes="76vw"
              priority={priority}
              className="block h-auto w-full"
            />
          ) : (
            <Placeholder label={alt} />
          )}
        </div>
      </div>
    </>
  );
}

function Placeholder({ label }: { label: string }) {
  return (
    <div
      role="img"
      aria-label={label}
      data-theme="web-dark"
      className="grid size-full place-items-center bg-canvas-deep p-6 text-center text-sm text-ink-muted"
    >
      <span aria-hidden className="size-16 rounded-2xl border border-line-strong/40" />
    </div>
  );
}
