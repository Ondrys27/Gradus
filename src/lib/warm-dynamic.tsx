"use client";

import { useState, useSyncExternalStore, type ComponentType } from "react";
import dynamic from "next/dynamic";

const subscribeNothing = () => () => {};

/**
 * A client-only part loaded on demand (like `dynamic(…, { ssr: false })`)
 * that, once its code is in the browser, renders straight away instead of
 * suspending for a moment (35.1). A suspended part shows its fallback and
 * React then holds the real content back for up to 300 ms, so a part whose
 * code was fetched ahead (`preload()`: on hover, on idle) should not suspend
 * at all. During hydration it renders as the server did (the fallback).
 */
export function warmDynamic<P extends object>(
  load: () => Promise<ComponentType<P>>,
  options: { loading?: () => React.ReactNode } = {},
) {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const preload = () => {
    pending ??= load().then((component) => {
      loaded = component;
      return component;
    });
    return pending;
  };
  const Lazy = dynamic(() => preload(), { ssr: false, loading: options.loading }) as ComponentType<P>;

  function Warm(props: P) {
    const hydrated = useSyncExternalStore(
      subscribeNothing,
      () => true,
      () => false,
    );
    // Fixed for this mount, so the part never swaps under the person's hands.
    const [ready] = useState(() => loaded);
    const Component = hydrated && ready ? ready : Lazy;
    return <Component {...props} />;
  }
  return Object.assign(Warm, { preload });
}
