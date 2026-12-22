/** Moves focus once React has drawn the change, so the keyboard stays where the person was working. */
export function focusSoon(id: string) {
  requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(id)?.focus()));
}
