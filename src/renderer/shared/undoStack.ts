/** Snapshot undo/redo: `push` records the state *before* a mutation. */
export class UndoStack<T> {
  private undoStack: T[] = [];
  private redoStack: T[] = [];

  constructor(private readonly max: number = 100) {}

  get canUndo(): boolean { return this.undoStack.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }
  get size(): number { return this.undoStack.length; }

  push(state: T): void {
    this.undoStack.push(state);
    if (this.undoStack.length > this.max) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  /** Returns the previous state, or null when there is nothing to undo. */
  undo(current: T): T | null {
    const prev = this.undoStack.pop();
    if (prev === undefined) return null;
    this.redoStack.push(current);
    return prev;
  }

  /** Returns the next state, or null when there is nothing to redo. */
  redo(current: T): T | null {
    const next = this.redoStack.pop();
    if (next === undefined) return null;
    this.undoStack.push(current);
    return next;
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}
