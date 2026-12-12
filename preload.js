const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("maestro", {
  call: (method, data) => ipcRenderer.invoke("request", method, data),
  listen: (fn) => ipcRenderer.on("event", (_, ev) => fn(ev)),
});
