/**
 * Which page changes are on their way. Links report here (see LinkBusy) and one
 * bar at the top of the page (see NavProgress) shows it, so the bar can never
 * end up inside a card or sheet.
 */
type Listener = () => void;
let pending = 0;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((l) => l());

/** Something started. Call the returned function when it finished, failed or was given up. */
export function beginNavigation() {
  let open = true;
  pending += 1;
  emit();
  return () => {
    if (!open) return;
    open = false;
    pending -= 1;
    emit();
  };
}

export const navigation = {
  subscribe(listener: Listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  busy: () => pending > 0,
};
