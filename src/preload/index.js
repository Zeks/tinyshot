import { contextBridge, ipcRenderer } from 'electron';
const api = {
    getSettings: () => ipcRenderer.invoke('settings:get'),
    saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
    pickFolder: () => ipcRenderer.invoke('settings:pickFolder'),
    capture: (args) => ipcRenderer.invoke('overlay:capture', args),
    closeOverlay: () => ipcRenderer.invoke('overlay:close'),
    listRecent: (limit) => ipcRenderer.invoke('editor:listRecent', limit),
    readImage: (file) => ipcRenderer.invoke('editor:readImage', file),
    saveEditor: (args) => ipcRenderer.invoke('editor:save', args),
    onOverlayInit: (cb) => ipcRenderer.on('overlay:init', (_e, args) => cb(args)),
    onEditorInit: (cb) => ipcRenderer.on('editor:init', (_e, args) => cb(args)),
};
contextBridge.exposeInMainWorld('tinyshot', api);
