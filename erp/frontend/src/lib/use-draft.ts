"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthStore } from "@/features/auth/store/auth-store";
import { merge, readDraft, removeDraft, writeDraft } from "./drafts";

// Key order must not make two equal forms look different.
const fingerprint = (value: unknown) =>
  JSON.stringify(value, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));

export interface FormDraft<T> {
  /** False until any saved draft has been read; render the form after that. */
  ready: boolean;
  /** What the form starts with: the saved draft, or `initial`. */
  value: T;
  restored: boolean;
  /** The record changed after the draft was started. */
  outdated: boolean;
  save: (value: T) => void;
  /** Forgets the draft; the caller puts the form back to `initial`. */
  discard: () => void;
  /** After a successful submit of a form that closes. Nothing more is saved. */
  complete: () => void;
  /** After a successful save of a form that stays open: these values are now the record. */
  commit: (value: T) => void;
}

/**
 * Keeps a form's values while the user is elsewhere. `form` names the company, form and record;
 * the signed-in user is added here, so drafts never cross accounts. Null turns it off.
 */
export function useDraft<T>(form: string | null, initial: T): FormDraft<T> {
  const userId = useAuthStore((s) => s.user?.id);
  const id = form && userId ? `${userId}|${form}` : null;
  const start = useRef(initial);
  const base = useRef(fingerprint(initial));
  const [state, setState] = useState({ ready: !id, value: initial, restored: false, outdated: false });
  const pending = useRef<{ value: T; timer: ReturnType<typeof setTimeout> } | null>(null);
  const closed = useRef(false);

  useEffect(() => {
    if (!id) return;
    let live = true;
    void readDraft(id).then((draft) => {
      if (!live) return;
      setState(draft
        ? { ready: true, value: merge(start.current, draft.data), restored: true, outdated: draft.base !== base.current }
        : { ready: true, value: start.current, restored: false, outdated: false });
    });
    return () => {
      live = false;
    };
  }, [id]);

  const flush = useCallback(() => {
    const waiting = pending.current;
    if (!id || !waiting) return;
    clearTimeout(waiting.timer);
    pending.current = null;
    // Back to where it started means there is nothing to keep.
    if (fingerprint(waiting.value) === base.current) void removeDraft(id);
    else void writeDraft(id, { savedAt: Date.now(), base: base.current, data: waiting.value });
  }, [id]);

  // Save what is waiting when the form closes, the tab is hidden or the page reloads.
  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && flush();
    const leaving = (e: BeforeUnloadEvent) => {
      if (!pending.current) return;
      flush();
      e.preventDefault(); // gives the write a moment to finish
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("beforeunload", leaving);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("beforeunload", leaving);
      flush();
    };
  }, [flush]);

  const save = useCallback((value: T) => {
    if (!id || closed.current) return;
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { value, timer: setTimeout(flush, 400) };
  }, [id, flush]);

  const drop = useCallback(() => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    if (id) void removeDraft(id);
  }, [id]);

  return {
    ...state,
    save,
    discard: () => {
      drop();
      setState({ ready: true, value: start.current, restored: false, outdated: false });
    },
    complete: () => {
      closed.current = true;
      drop();
    },
    commit: (value: T) => {
      drop();
      start.current = value;
      base.current = fingerprint(value);
      setState({ ready: true, value, restored: false, outdated: false });
    },
  };
}
