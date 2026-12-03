"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { whenIdle } from "@/lib/idle";
import { isPathAllowed } from "../nav-items";
import { useNavAccess } from "../use-nav";
import { hrefOfSection, sectionOfHref, targetId, topSections } from "./prefetch-logic";
import { readVisits, useWarmTargets, warm } from "./prefetch-store";

type Warmers = typeof import("./warmers");

/** The warmers' code (every section's queries) comes on the first idle moment, not with the app. */
const loadWarmers = () => import("./warmers");

/**
 * Reads ahead what the person is about to open (35.1): the sections they
 * point at in the menu, a deal or a note they point at, and right after the
 * start the two sections they open most on this device (their pages too).
 * Mounted once the first page is on screen (AppShell), so it never competes
 * with it.
 */
export function PrefetchHost() {
  const targets = useWarmTargets();
  const [warmers, setWarmers] = useState<Warmers | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const access = useNavAccess();

  useEffect(() => {
    let cancelled = false;
    void loadWarmers().then((module) => {
      if (!cancelled) setWarmers(module);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Once per page load: the two most used sections, their data and their pages.
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (started) return;
    setStarted(true);
    return whenIdle(() => {
      for (const key of topSections(readVisits(), sectionOfHref(pathname))) {
        const href = hrefOfSection(key);
        if (!href || !isPathAllowed(href, access)) continue;
        router.prefetch(href);
        warm({ kind: "section", key });
      }
    });
  }, [started, pathname, router, access]);

  if (!warmers) return null;
  return (
    <>
      {targets.map((target) => {
        const id = targetId(target);
        if (target.kind === "deal") return <warmers.DealWarmer key={id} id={target.id} />;
        if (target.kind === "note") return <warmers.NoteWarmer key={id} id={target.id} />;
        const Warmer = warmers.SECTION_WARMERS[target.key];
        return Warmer ? <Warmer key={id} /> : null;
      })}
    </>
  );
}
