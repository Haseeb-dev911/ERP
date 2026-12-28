export function DraftNotice({ show, outdated, onDiscard, className = "" }: { show: boolean; outdated?: boolean; onDiscard: () => void; className?: string }) {
  if (!show) return null;
  return (
    <div className={`draft-notice no-print ${className}`} role="status">
      <span>
        Restored what you had typed but not saved.
        {outdated && " The saved record has changed since then, so check before saving."}
      </span>
      <button type="button" className="link" onClick={onDiscard}>Discard draft</button>
    </div>
  );
}
