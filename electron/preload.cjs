const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('shiftProDesktop', {
  isDesktop: true,
  platform: process.platform,
});
