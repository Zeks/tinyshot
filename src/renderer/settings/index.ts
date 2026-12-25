import type { Settings } from '../shared/settings.js';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const hotkeyBtn = $('hotkey');
const folderInput = $<HTMLInputElement>('folder');
const thumb = $<HTMLInputElement>('thumb');
const thumbOut = $<HTMLOutputElement>('thumbOut');
const cursor = $<HTMLInputElement>('cursor');
const status = $('status');

let settings: Settings | null = null;

function acceleratorFromEvent(e: KeyboardEvent): string | null {
  const key = e.key.toLowerCase();
  const named: Record<string, string> = { printscreen: 'printscreen', escape: 'escape', delete: 'delete' };
  let main: string;
  if (named[key]) main = named[key];
  else if (key === ' ') main = 'space';
  else if (/^f\d+$/.test(key)) main = key;
  // Physical key (e.code), so recording works under the Russian layout too.
  else if (/^Key[A-Z]$/.test(e.code)) main = e.code.slice(3).toLowerCase();
  else if (/^Digit\d$/.test(e.code)) main = e.code.slice(5);
  else if (key.length === 1) main = key;
  else return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('ctrl');
  if (e.altKey) parts.push('alt');
  if (e.shiftKey) parts.push('shift');
  if (e.metaKey) parts.push('super');
  parts.push(main);
  return parts.join('+');
}

async function load(): Promise<void> {
  settings = await window.tinyshot.getSettings();
  hotkeyBtn.textContent = settings.hotkey;
  folderInput.value = settings.targetFolder;
  thumb.value = String(settings.flowThumbSize);
  thumbOut.textContent = `${settings.flowThumbSize}px`;
  cursor.checked = settings.captureWithCursor;
}

hotkeyBtn.addEventListener('click', () => {
  hotkeyBtn.textContent = 'press keys…';
  const handler = (e: KeyboardEvent): void => {
    e.preventDefault();
    const accel = acceleratorFromEvent(e);
    if (accel && settings) {
      settings.hotkey = accel;
      hotkeyBtn.textContent = accel;
    }
    window.removeEventListener('keydown', handler, true);
  };
  window.addEventListener('keydown', handler, true);
});

$('browse').addEventListener('click', async () => {
  const picked = await window.tinyshot.pickFolder();
  if (picked) folderInput.value = picked;
});

thumb.addEventListener('input', () => {
  thumbOut.textContent = `${thumb.value}px`;
});

$('save').addEventListener('click', async () => {
  if (!settings) return;
  const { settings: saved, hotkeyOk } = await window.tinyshot.saveSettings({
    ...settings,
    targetFolder: folderInput.value.trim() || settings.targetFolder,
    flowThumbSize: Number(thumb.value),
    captureWithCursor: cursor.checked,
  });
  settings = saved;
  status.textContent = hotkeyOk ? 'Saved.' : `Saved, but hotkey ${saved.hotkey} is already taken.`;
});

void load();
