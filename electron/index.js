const electron = require("electron");
const { app, BrowserWindow, ipcMain } = electron;
const path = require("path");

function createWindow() {
  let fullscreen = false;
  let fullscreenPreferences = {
    width: 1920,
    height: 1080,
    minWidth: 1920,
    minHeight: 1080
  };
  if (process.env.FULL_SCREEN === "1") {
    console.log('fullscreen detected')
    fullscreen = true;
    fullscreenPreferences = {
      minWidth: 1920,
      minHeight: 1080
    };
  }

  const win = new BrowserWindow({
    fullscreen,
    autoHideMenuBar: true,
    ...fullscreenPreferences,
    webPreferences: {
      nodeIntegration: false,
      webSecurity: false,
      contextIsolation: true,
      preload: path.join(__dirname, "./preload.js"),
    },
  });
  // disable alt for menu bar
  //   win.setMenu(null);

  const userAgent =
    "Mozilla/5.0 (SMART-TV; LINUX; Tizen 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Version/5.0 TV Safari/537.36";

  win.webContents.setUserAgent(userAgent);

  win.loadFile(path.join(__dirname, "./static/build/index.html"), {
    userAgent:
      "Mozilla/5.0 (SMART-TV; LINUX; Tizen 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Version/5.0 TV Safari/537.36",
  });

  ipcMain.on("exitApp", () => {
    app.quit();
  });
}

app.whenReady().then(async () => {
  if (electron.components) {
    await electron.components.whenReady();
  }
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
