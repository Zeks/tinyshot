import os from 'node:os';
import path from 'node:path';
export const DEFAULT_SETTINGS = {
    hotkey: 'ctrl+printscreen',
    targetFolder: path.join(os.homedir(), 'Pictures', 'Screenshots'),
    flowThumbSize: 120,
};
/** Validate untrusted persisted JSON; fall back to defaults per-field. */
export function parseSettings(raw) {
    const out = { ...DEFAULT_SETTINGS };
    if (typeof raw !== 'object' || raw === null)
        return out;
    const r = raw;
    if (typeof r.hotkey === 'string' && r.hotkey.trim())
        out.hotkey = r.hotkey.trim();
    if (typeof r.targetFolder === 'string' && r.targetFolder.trim())
        out.targetFolder = r.targetFolder.trim();
    if (typeof r.flowThumbSize === 'number' && Number.isFinite(r.flowThumbSize)) {
        out.flowThumbSize = Math.min(400, Math.max(40, Math.round(r.flowThumbSize)));
    }
    return out;
}
