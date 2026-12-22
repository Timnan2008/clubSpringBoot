const { contextBridge, ipcRenderer } = require("electron");
// 小窗只用播放需要的接口：取当前视频、同步画面比例、关闭窗口。
contextBridge.exposeInMainWorld(
  "clubPlayer",
  Object.freeze({
    ready: () => ipcRenderer.invoke("club:player-ready"),
    setRatio: (ratio) => ipcRenderer.invoke("club:player-ratio", ratio),
    minimize: () => ipcRenderer.invoke("club:player-minimize"),
    close: () => ipcRenderer.invoke("club:player-close"),
    onSource: (callback) => {
      const handler = (_, source) => callback(source);
      ipcRenderer.on("club:player-source", handler);
      return () => ipcRenderer.removeListener("club:player-source", handler);
    },
  }),
);
