"use client";
import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { createPortal } from "react-dom";

export const Progress = () => <span className="progress no-print" role="progressbar" aria-label="Loading" />;

/** The progress bar from the click until the next page is on screen. Drawn on <body>, so no transformed parent boxes it in. */
const Navigating = () => (useLinkStatus().pending ? createPortal(<Progress />, document.body) : null);

/** A link to another page of the app. There is no route-level loading screen, so the link itself shows progress. */
export const PageLink = ({ children, ...props }: ComponentProps<typeof Link>) => (
  <Link {...props}>
    {children}
    <Navigating />
  </Link>
);
