// Dragging stacks out of Storage (onto machines, launchers or the trash).
// Browsers hide drag data until the drop, so the item being dragged is also
// kept here: targets can then light up green or red while you hover.

export const DRAG_TYPE = 'application/x-silo-item';

let current: string | null = null;
/** Which stored piece of gear is dragged (see core/inventory.ts), if it matters. */
let piece: number | undefined;

export function startDrag(e: DragEvent, item: string, which?: number): void {
  current = item;
  piece = which;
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

/** The stored piece of gear being dragged. Stays set after the drag, for the drop. */
export function draggedPiece(): number | undefined {
  return piece;
}

/** The dropped item. */
export function dropped(e: DragEvent): string | null {
  return e.dataTransfer?.getData(DRAG_TYPE) || current;
}

/** Drag type for moving a machine card around the base. */
export const MACHINE_TYPE = 'application/x-silo-machine';
let moving: string | null = null;

export function startMove(e: DragEvent, uid: number): void {
  moving = String(uid);
  e.dataTransfer?.setData(MACHINE_TYPE, moving);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}

// Chrome sometimes loses a drop: when the page is busy re-rendering, the mouse
// can come up before the browser has heard that the target accepted the drag
// (or before a dragover reached it at all), and the drag just ends. So when a
// drag ends without a drop, ask what's under the pointer whether it takes the
// item and, if it does, deliver the drop ourselves.
let gotDrop = false;
if (typeof document !== 'undefined') {
  document.addEventListener('dragstart', () => (gotDrop = false), true);
  document.addEventListener('drop', () => (gotDrop = true), true);
  document.addEventListener(
    'dragend',
    (e) => {
      const at = !gotDrop && (e.clientX || e.clientY) ? document.elementFromPoint(e.clientX, e.clientY) : null;
      if (at && (current || moving)) {
        const dt = new DataTransfer();
        if (current) dt.setData(DRAG_TYPE, current);
        if (moving) dt.setData(MACHINE_TYPE, moving);
        const init = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey };
        const over = new DragEvent('dragover', init);
        at.dispatchEvent(over);
        if (over.defaultPrevented) at.dispatchEvent(new DragEvent('drop', init));
      }
      moving = null;
    },
    true,
  );
}
