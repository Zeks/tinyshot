import os from 'node:os';
import path from 'node:path';

export interface Settings {
  /** Electron accelerator, e.g. "ctrl+printscreen". */
  hotkey: string;
  targetFolder: string;
  /** Flow-strip thumbnail height in px. */
  flowThumbSize: number;
  /** Whether the frozen snapshot shows the cursor (default true). */
  captureWithCursor: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  hotkey: 'ctrl+printscreen',
  targetFolder: path.join(os.homedir(), 'Pictures', 'Screenshots'),
  flowThumbSize: 120,
  captureWithCursor: true,
};

/** Validate untrusted persisted JSON; fall back to defaults per-field. */
export function parseSettings(raw: unknown): Settings {
  const out = { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.hotkey === 'string' && r.hotkey.trim()) out.hotkey = r.hotkey.trim();
  if (typeof r.targetFolder === 'string' && r.targetFolder.trim()) out.targetFolder = r.targetFolder.trim();
  if (typeof r.flowThumbSize === 'number' && Number.isFinite(r.flowThumbSize)) {
    out.flowThumbSize = Math.min(400, Math.max(40, Math.round(r.flowThumbSize)));
  }
  if (typeof r.captureWithCursor === 'boolean') out.captureWithCursor = r.captureWithCursor;
  return out;
}
