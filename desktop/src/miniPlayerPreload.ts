import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('bitchordMini', {
  getState: () => ipcRenderer.invoke('bitchord-mini-win:get-state'),
  onState: (callback: (state: unknown) => void) => {
    const handler = (_event: unknown, state: unknown) => callback(state);
    ipcRenderer.on('bitchord-mini:state', handler);
    return () => ipcRenderer.removeListener('bitchord-mini:state', handler);
  },
  sendAction: (action: unknown) => ipcRenderer.send('bitchord-mini-win:action', action),
  focusMain: () => ipcRenderer.send('bitchord-mini-win:focus-main'),
  togglePin: () => ipcRenderer.send('bitchord-mini-win:toggle-pin'),
  close: () => ipcRenderer.send('bitchord-mini-win:close'),
});
