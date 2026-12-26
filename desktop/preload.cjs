/**
 * WArsip Desktop — preload aman (contextIsolation: true, sandbox: true).
 * Hanya menjembatani API desktop terbatas ke halaman setup/error.
 * Halaman aplikasi WArsip (frontend) sendiri tidak memerlukan API ini.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('warsipDesktop', {
  getState: () => ipcRenderer.invoke('desktop:get-state'),
  testLocal: (payload) => ipcRenderer.invoke('desktop:test-local', payload),
  saveLocal: (payload) => ipcRenderer.invoke('desktop:save-local', payload),
  testRemote: (url) => ipcRenderer.invoke('desktop:test-remote', url),
  saveRemote: (url) => ipcRenderer.invoke('desktop:save-remote', url),
  closeSetup: () => ipcRenderer.invoke('desktop:close-setup'),
  reloadApp: () => ipcRenderer.invoke('desktop:reload-app'),
  switchMode: () => ipcRenderer.invoke('desktop:switch-mode'),
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', url),
  platform: process.platform,
});
