"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useAfterContent } from "@/lib/after-content";
import { useSession } from "./queries";
import { takeSpaceIntro } from "./space-intro";

/** The dialogs load only when asked for: they stay out of the app's first bundle (35.1). */
const SpaceCreateDialog = dynamic(
  () => import("./space-create-dialogs").then((module) => module.SpaceCreateDialog),
  { ssr: false },
);
const SpaceIntroDialog = dynamic(
  () => import("./space-create-dialogs").then((module) => module.SpaceIntroDialog),
  { ssr: false },
);

/** Asks the "Add a company" dialog to open (the switcher's last item). */
const CREATE_EVENT = "gradus:space-create";

export function requestSpaceCreate() {
  window.dispatchEvent(new Event(CREATE_EVENT));
}

/**
 * "Add a company" (38.1) and, after the reload into the new company, its
 * short introduction. Mounted once in the top bar, next to the naming dialog.
 */
export function SpaceCreateHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onRequest = () => setOpen(true);
    window.addEventListener(CREATE_EVENT, onRequest);
    return () => window.removeEventListener(CREATE_EVENT, onRequest);
  }, []);
  return (
    <>
      {open && <SpaceCreateDialog onClose={() => setOpen(false)} />}
      <SpaceIntroHost />
    </>
  );
}

/**
 * The short introduction of a company just added (38.1): what is ready in
 * it, the two first steps; "Continue" opens "Connect Gradus with your AI"
 * for it (38.2). Once, in the company it was made for, after the page under
 * it is on screen.
 */
function SpaceIntroHost() {
  const { spaceId, spaces } = useSession();
  const contentReady = useAfterContent();
  const wanted = useRef<boolean | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (wanted.current !== null) return;
    const storage = typeof window === "undefined" ? null : window.sessionStorage;
    wanted.current = takeSpaceIntro(storage, spaceId);
  }, [spaceId]);

  useEffect(() => {
    if (!contentReady || !wanted.current) return;
    wanted.current = false;
    setOpen(true);
  }, [contentReady]);

  if (!open) return null;
  const name = spaces.find((space) => space.spaceId === spaceId)?.companyName ?? "";
  return <SpaceIntroDialog spaceId={spaceId} name={name} onClose={() => setOpen(false)} />;
}

