// Renderer-side type only (main process owns the real settings module).
export interface Settings {
  hotkey: string;
  targetFolder: string;
  flowThumbSize: number;
}
