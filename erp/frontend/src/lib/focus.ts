/** Scrolls to and focuses the first field marked invalid, once React has drawn the errors. */
export function focusFirstInvalid(root?: ParentNode | null) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const field = (root ?? document).querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.scrollIntoView({ block: "center" });
    field?.focus({ preventScroll: true });
  }));
}
