import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings } from '../src/shared/settings';

describe('parseSettings', () => {
  it('returns defaults for junk input', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('nope')).toEqual(DEFAULT_SETTINGS);
  });
  it('keeps valid fields and clamps flowThumbSize', () => {
    const s = parseSettings({ hotkey: 'ctrl+shift+s', targetFolder: 'D:\\x', flowThumbSize: 9999 });
    expect(s.hotkey).toBe('ctrl+shift+s');
    expect(s.targetFolder).toBe('D:\\x');
    expect(s.flowThumbSize).toBe(400);
  });
});
