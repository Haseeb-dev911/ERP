"use client";

/** A screen that fails to draw leaves the sidebar usable and can be tried again. */
export default function ScreenError({ reset }: { reset: () => void }) {
  return (
    <div className="card p-6" role="alert">
      <p>This page could not be shown.</p>
      <button type="button" className="btn mt-3" onClick={reset}>Try again</button>
    </div>
  );
}
