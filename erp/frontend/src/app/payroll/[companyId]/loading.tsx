/** Shown at once on navigation, inside the sidebar layout, while the next page loads. */
export default function Loading() {
  return (
    <div className="space-y-4" aria-label="Loading">
      <div className="skeleton h-9 w-60" />
      <div className="card space-y-3 p-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-6" />)}</div>
    </div>
  );
}
