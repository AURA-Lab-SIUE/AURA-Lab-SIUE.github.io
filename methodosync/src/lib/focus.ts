/** Move keyboard focus once React has drawn the change that removed the old target. */
export function focusSoon(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus())
}

/**
 * After deleting item `index` of `ids`, focus the item that took its place, else
 * the one before it, else `fallbackId`. Without this, focus drops to the top of
 * the page and a keyboard user has to tab all the way back.
 */
export function focusNeighbor(ids: string[], index: number, fallbackId: string) {
  focusSoon(ids[index + 1] ?? ids[index - 1] ?? fallbackId)
}
