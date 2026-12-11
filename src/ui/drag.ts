// Dragging stacks out of Storage (onto machines, launchers or the trash).
// Browsers hide drag data until the drop, so the item being dragged is also
// kept here: targets can then light up green or red while you hover.

export const DRAG_TYPE = 'application/x-silo-item';

let current: string | null = null;

export function startDrag(e: DragEvent, item: string): void {
  current = item;
  e.dataTransfer?.setData(DRAG_TYPE, item);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}

export function endDrag(): void {
  current = null;
}

/** The item being dragged from Storage, or null. */
export function dragged(e: DragEvent): string | null {
  return e.dataTransfer?.types.includes(DRAG_TYPE) ? current : null;
}

/** The dropped item. */
export function dropped(e: DragEvent): string | null {
  return e.dataTransfer?.getData(DRAG_TYPE) || current;
}
