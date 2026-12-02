/** Focuses `target` on the next frame, once a closing dialog has left the page and released focus. */
export const focusAfterDialogCloses = (target: () => HTMLElement | null | undefined) =>
  requestAnimationFrame(() => target()?.focus());
