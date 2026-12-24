const path = require("node:path");
const { app, BrowserWindow, Menu, session, shell } = require("electron");

const TARGET_URL = "https://besuite.makemeartist.com/app/dashboard";
const PARTITION = "persist:mma-besuite";

let mainWindow = null;

function isTrustedAppUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return (
      u.protocol === "https:" &&
      (u.hostname === "besuite.makemeartist.com" || u.hostname === "webinar.makemeartist.com")
    );
  } catch {
    return false;
  }
}

function createWindow() {
  const ses = session.fromPartition(PARTITION);

  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowed = ["media", "display-capture", "notifications", "clipboard-sanitized-write", "fullscreen"];
    if (allowed.includes(permission) && isTrustedAppUrl(webContents.getURL())) {
      callback(true);
      return;
    }
    callback(false);
  });

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: "MMA_BeSuite",
    backgroundColor: "#0c0a06",
    autoHideMenuBar: true,
    show: false,
    icon: path.join(__dirname, "build", "icon.ico"),
    webPreferences: {
      partition: PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  Menu.setApplicationMenu(null);

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isTrustedAppUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          title: "MMA_BeSuite",
          backgroundColor: "#0c0a06",
          autoHideMenuBar: true,
          icon: path.join(__dirname, "build", "icon.ico"),
          webPreferences: {
            partition: PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (url.startsWith("https://") || url.startsWith("http://") || url.startsWith("mailto:") || url.startsWith("tel:")) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, _errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (validatedURL && validatedURL.startsWith("file://")) return;
    mainWindow?.loadFile(path.join(__dirname, "offline.html")).catch(() => {});
  });

  mainWindow.loadURL(TARGET_URL);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
