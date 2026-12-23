import { describe, expect, it } from 'vitest';
import { UndoStack } from '../src/renderer/shared/undoStack';

describe('UndoStack', () => {
  it('undo returns the previous state and redo returns the next', () => {
    const s = new UndoStack<string>();
    s.push('a');
    s.push('b');
    expect(s.undo('c')).toBe('b');
    expect(s.undo('b')).toBe('a');
    expect(s.undo('a')).toBeNull();
    expect(s.redo('a')).toBe('b');
    expect(s.redo('b')).toBe('c');
    expect(s.redo('c')).toBeNull();
  });
  it('a new push clears the redo stack', () => {
    const s = new UndoStack<string>();
    s.push('a');
    expect(s.undo('b')).toBe('a');
    s.push('x');
    expect(s.canRedo).toBe(false);
    expect(s.redo('x')).toBeNull();
  });
  it('caps the undo depth', () => {
    const s = new UndoStack<number>(3);
    for (let i = 0; i < 5; i++) s.push(i);
    expect(s.size).toBe(3);
    expect(s.undo(99)).toBe(4);
    expect(s.undo(4)).toBe(3);
    expect(s.undo(3)).toBe(2);
    expect(s.undo(2)).toBeNull();
  });
  it('clear empties both stacks', () => {
    const s = new UndoStack<string>();
    s.push('a');
    s.undo('b');
    s.clear();
    expect(s.canUndo).toBe(false);
    expect(s.canRedo).toBe(false);
  });
});
