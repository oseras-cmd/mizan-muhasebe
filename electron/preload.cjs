const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("mizanDesktop", true);
contextBridge.exposeInMainWorld("mizanVersion", null);
contextBridge.exposeInMainWorld("mizanBridge", {
  getVersion: () => ipcRenderer.invoke("app:get-version"),
  checkUpdates: () => ipcRenderer.invoke("app:check-updates"),
  /** TCMB günlük kur XML'ini ana süreç üzerinden çeker (CORS yok) */
  fetchTcmb: () => ipcRenderer.invoke("tcmb:fetch-today"),
  /** Yerel işletim sistemi bildirimi gösterir (Windows bildirim merkezine güvenilir düşer) */
  notify: (payload) => ipcRenderer.invoke("notify:show", payload),
  /** Bildirime tıklanınca uygulama içindeki sayfayı açar */
  onNavigate: (cb) => {
    ipcRenderer.on("notify:navigate", (_event, route) => cb(route));
  },
  /** Windows başlangıcında otomatik çalıştırma durumu */
  getAutoLaunch: () => ipcRenderer.invoke("app:get-auto-launch"),
  setAutoLaunch: (enabled) => ipcRenderer.invoke("app:set-auto-launch", Boolean(enabled)),
  onAutoLaunchChanged: (cb) => {
    ipcRenderer.on("app:auto-launch-changed", (_event, state) => cb(state));
  },
});

// Sync sürümü ana süreçten al ve window.mizanVersion'a yaz
ipcRenderer.invoke("app:get-version").then((v) => {
  window.mizanVersion = v;
});
