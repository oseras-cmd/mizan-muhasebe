const { app, BrowserWindow, shell, ipcMain, Notification, Tray, Menu, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");
const http = require("http");
const https = require("https");

const GITHUB_REPO = "oseras-cmd/mizan-muhasebe";

function isNewerVersion(current, candidate) {
  const parse = (v) =>
    v
      .replace(/^v/i, "")
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
  const a = parse(current);
  const b = parse(candidate);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (y > x) return true;
    if (y < x) return false;
  }
  return false;
}

function fetchJson(url, headers) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      { method: "GET", headers: headers || {} },
      (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          if (res.headers.location) {
            fetchJson(res.headers.location, headers).then(resolve, reject);
          } else {
            reject(new Error("Redirect without location"));
          }
          res.resume();
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(15000, () => req.destroy(new Error("timeout")));
    req.end();
  });
}

// Windows'ta bildirimlerin doğru uygulama adıyla görünmesi için kimlik gerekir.
if (process.platform === "win32") {
  app.setAppUserModelId("com.mizan.muhasebe");
}

ipcMain.handle("app:get-version", () => app.getVersion());

let mainWindow = null;
let tray = null;
let isQuitting = false;
let hideNoticeShown = false;

// Windows başlangıcında otomatik çalıştırma (portable exe dahil).
const AUTO_LAUNCH_SUPPORTED = process.platform === "win32";
const START_HIDDEN = process.argv.includes("--hidden");

function loginTarget() {
  // Portable exe geçici klasöre açılır; gerçek exe yolu PORTABLE_EXECUTABLE_FILE'da olur.
  const portableExe = process.env.PORTABLE_EXECUTABLE_FILE;
  return { path: portableExe || process.execPath, args: ["--hidden"] };
}

function getAutoLaunchState() {
  if (!AUTO_LAUNCH_SUPPORTED || !app.isPackaged) {
    return { available: false, enabled: false };
  }
  try {
    const target = loginTarget();
    const settings = app.getLoginItemSettings({ path: target.path, args: target.args });
    return { available: true, enabled: Boolean(settings.openAtLogin) };
  } catch {
    return { available: false, enabled: false };
  }
}

function setAutoLaunchState(enabled) {
  if (!AUTO_LAUNCH_SUPPORTED || !app.isPackaged) {
    return { available: false, enabled: false };
  }
  try {
    const target = loginTarget();
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: target.path,
      args: target.args,
    });
  } catch {
    // ignore
  }
  return getAutoLaunchState();
}

function sendAutoLaunchState(state) {
  try {
    const win = mainWindow || BrowserWindow.getAllWindows()[0];
    if (win && !win.isDestroyed()) win.webContents.send("app:auto-launch-changed", state);
  } catch {
    // ignore
  }
}

ipcMain.handle("app:get-auto-launch", () => getAutoLaunchState());
ipcMain.handle("app:set-auto-launch", (_event, enabled) => {
  const state = setAutoLaunchState(enabled);
  buildTrayMenu();
  sendAutoLaunchState(state);
  return state;
});

function showMainWindow() {
  const win = mainWindow || BrowserWindow.getAllWindows()[0];
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// Yerel bildirimler ana süreçten gönderilir. Windows'ta bildirim merkezinde
// kalıcı olur, tıklanınca pencere öne gelir ve ilgili sayfa açılır.
const recentNotificationTags = new Map();
ipcMain.handle("notify:show", (_event, payload) => {
  if (!Notification.isSupported() || !payload || !payload.title) return false;
  try {
    const tag = String(payload.tag || payload.title);
    const now = Date.now();
    const last = recentNotificationTags.get(tag);
    if (last && now - last < 5000) return true; // kısa süreli tekrarı engelle
    recentNotificationTags.set(tag, now);
    if (recentNotificationTags.size > 50) {
      for (const [key, time] of recentNotificationTags) {
        if (now - time > 60000) recentNotificationTags.delete(key);
      }
    }

    const notification = new Notification({
      title: String(payload.title),
      body: String(payload.body || ""),
    });
    notification.on("click", () => {
      const win = mainWindow || BrowserWindow.getAllWindows()[0];
      if (!win) return;
      showMainWindow();
      if (payload.route) win.webContents.send("notify:navigate", String(payload.route));
    });
    notification.show();
    return true;
  } catch {
    return false;
  }
});

/**
 * TCMB günlük kur XML'ini ana süreçte çeker (renderer'da CORS engellenir,
 * ana süreçte Node https doğrudan erişir). Bugün-cuma/hafta sonu bugün.xml
 * 404 verebilir; bu durumda en son iş günü klasöründen kur alınır.
 */
ipcMain.handle("tcmb:fetch-today", async () => {
  const fetchXml = (url) =>
    new Promise((resolve, reject) => {
      const req = https.request(url, { method: "GET", headers: { "User-Agent": "Mizan-Desktop" } }, (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          res.resume();
          if (res.headers.location) fetchXml(res.headers.location).then(resolve, reject);
          else reject(new Error("Redirect without location"));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => resolve(data));
      });
      req.on("error", reject);
      req.setTimeout(15000, () => req.destroy(new Error("timeout")));
      req.end();
    });

  // Hafta sonu: bugün.xml 404 → geriye doğru iş günü tara (en fazla 4 gün)
  for (let back = 0; back < 4; back++) {
    const d = new Date();
    d.setDate(d.getDate() - back);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    const url =
      back === 0
        ? "https://www.tcmb.gov.tr/kurlar/today.xml"
        : `https://www.tcmb.gov.tr/kurlar/${yyyy}${mm}/${dd}${mm}${yyyy}.xml`;
    try {
      const xml = await fetchXml(url);
      return { ok: true, xml, url };
    } catch (err) {
      if (back === 3) return { ok: false, error: String(err) };
    }
  }
  return { ok: false, error: "unreachable" };
});

// İsteğe bağlı yapılandırma: userData içinde mizan-updates.json dosyası
// { "repo": "sahip/depo", "token": "ghp_..." } — özel depolar için gerekir
function readUpdateConfig() {
  try {
    const cfgPath = path.join(app.getPath("userData"), "mizan-updates.json");
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    }
  } catch {
    // ignore
  }
  return {};
}

ipcMain.handle("app:check-updates", async () => {
  try {
    const cfg = readUpdateConfig();
    const repo = cfg.repo || GITHUB_REPO;
    const headers = {
      Accept: "application/vnd.github+json",
      "User-Agent": "Mizan-Desktop",
    };
    const token =
      cfg.token || process.env.MIZAN_GITHUB_TOKEN || "";
    if (token) headers.Authorization = `Bearer ${token}`;
    const payload = await fetchJson(
      `https://api.github.com/repos/${repo}/releases/latest`,
      headers,
    );
    const tag = (payload.tag_name || "").replace(/^v/i, "");
    if (!tag) return null;
    const exeAsset = (payload.assets || []).find((a) =>
      a.name.toLowerCase().endsWith(".exe"),
    );
    const currentVersion = app.getVersion();
    return {
      currentVersion,
      latestVersion: tag,
      updateAvailable: isNewerVersion(currentVersion, tag),
      releaseUrl:
        (exeAsset && exeAsset.browser_download_url) ||
        payload.html_url ||
        `https://github.com/${repo}/releases`,
      notes: (payload.body || "").slice(0, 500),
    };
  } catch {
    return null;
  }
});

// Portable: store userData next to the exe
const isPortable = process.env.PORTABLE_EXECUTABLE_DIR || process.env.ELECTRON_IS_PORTABLE;
if (isPortable) {
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
  app.setPath("userData", path.join(portableDir, "mizan-data"));
}

const DIST = path.join(__dirname, "..", "dist");
const FIXED_PORT = 27182; // Sabit port — localStorage her zaman aynı origin'de kalır

function createServer() {
  return new Promise((resolve, reject) => {
    const mimeTypes = {
      ".html": "text/html",
      ".js": "text/javascript",
      ".css": "text/css",
      ".json": "application/json",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".ico": "image/x-icon",
      ".woff": "font/woff",
      ".woff2": "font/woff2",
    };

    const server = http.createServer((req, res) => {
      const urlPath = req.url.split("?")[0];
      let filePath = path.join(DIST, urlPath === "/" ? "index.html" : urlPath);

      // If file doesn't exist, serve index.html (SPA fallback)
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST, "index.html");
      }

      const ext = path.extname(filePath);
      const contentType = mimeTypes[ext] || "application/octet-stream";

      try {
        const data = fs.readFileSync(filePath);
        res.writeHead(200, { "Content-Type": contentType });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end("Not found");
      }
    });

    server.on("error", (err) => {
      if (err.code === "EADDRINUSE") {
        // Port zaten mevcut — muhtemelen önceki instancia hâlâ çalışıyor
        // Sadece yeni pencere aç
        resolve({ server: null, port: FIXED_PORT });
      } else {
        reject(err);
      }
    });

    server.listen(FIXED_PORT, "127.0.0.1", () => {
      resolve({ server, port: FIXED_PORT });
    });
  });
}

function createWindow(baseUrl) {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: "Mizan",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, "preload.cjs"),
      // Pencere gizli/tepsi durumundayken de saatlik hatırlatma zamanlayıcısı çalışsın
      backgroundThrottling: false,
    },
    autoHideMenuBar: true,
    show: false,
  });

  mainWindow = win;
  win.loadURL(baseUrl);

  // Kapat düğmesi uygulamayı kapatmaz; pencereyi tepsiye gizler ve hatırlatmalar
  // arka planda çalışmaya devam eder. Gerçek çıkış tepsi menüsündedir.
  win.on("close", (event) => {
    if (isQuitting || !tray) return;
    event.preventDefault();
    win.hide();
    if (!hideNoticeShown && Notification.isSupported()) {
      hideNoticeShown = true;
      try {
        const info = new Notification({
          title: "Mizan arka planda çalışıyor",
          body: "Hatırlatmalar 10:00–18:00 arası her saat başı gelir. Çıkmak için tepsi simgesini kullanın.",
        });
        info.on("click", showMainWindow);
        info.show();
      } catch {
        /* bildirim gösterilemezse sessizce geç */
      }
    }
  });

  win.once("ready-to-show", () => {
    // Windows başlangıcında --hidden ile açılırsa pencere gizli kalır, tepsi çalışır.
    if (!START_HIDDEN) win.show();
  });

  // Open external links in system browser — yalnızca http(s) protokolleri
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  // Uygulama penceresi yalnızca kendi sunucusunda kalır (dış gezinme engellenir)
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(baseUrl)) event.preventDefault();
  });

  return win;
}

// Tek kopya: uygulama zaten çalışıyorsa ikinci kez açılmaz, mevcut pencere öne gelir.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => showMainWindow());
}

function buildTrayMenu() {
  if (!tray) return;
  const auto = getAutoLaunchState();
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Mizan'ı Aç", click: () => showMainWindow() },
      { type: "separator" },
      {
        label: "Windows başlangıcında çalıştır",
        type: "checkbox",
        checked: auto.enabled,
        enabled: auto.available,
        click: (menuItem) => {
          const state = setAutoLaunchState(menuItem.checked);
          buildTrayMenu();
          sendAutoLaunchState(state);
        },
      },
      { type: "separator" },
      {
        label: "Çıkış",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
}

function createTray() {
  try {
    const iconPath = path.join(__dirname, "tray.png");
    let icon = nativeImage.createFromPath(iconPath);
    if (icon.isEmpty()) {
      icon = nativeImage.createEmpty();
    }
    tray = new Tray(icon);
    tray.setToolTip("Mizan — arka planda çalışıyor · Hatırlatmalar 10:00–18:00");
    buildTrayMenu();
    tray.on("click", () => showMainWindow());
    tray.on("double-click", () => showMainWindow());
  } catch {
    // Tepsi oluşturulamazsa uygulama normal pencere davranışıyla çalışır.
    tray = null;
  }
}

// Uygulama tamamen kapanırken (tepsi → Çıkış) sunucuyu kapat.
app.on("before-quit", () => {
  isQuitting = true;
});

app.whenReady().then(async () => {
  if (!gotSingleInstanceLock) return;

  // Ensure userData directory exists
  const userDataPath = app.getPath("userData");
  if (!fs.existsSync(userDataPath)) {
    fs.mkdirSync(userDataPath, { recursive: true });
  }

  const { server, port } = await createServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  createWindow(baseUrl);
  createTray();

  // Tepsi varken pencere kapansa da uygulama arka planda kalır.
  app.on("window-all-closed", () => {
    if (!tray) {
      if (server) server.close();
      app.quit();
    }
  });
});

app.on("activate", async () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    const { server, port } = await createServer();
    createWindow(`http://127.0.0.1:${port}`);
  } else {
    showMainWindow();
  }
});
