# Crunchyroll [![PayPal donate](https://www.paypalobjects.com/en_US/i/btn/btn_donate_SM.gif)](https://www.paypal.com/donate/?hosted_button_id=SLLWEKD6QD5UJ)

## TIZEN Installation

Pick one of the three methods below. They all install the same app: the online version, which updates itself, so you only install it once.

### Before you start: Developer Mode

Every method needs the TV in Developer Mode and on the same network as your computer or phone.

1. Get the IP address of your computer (or phone, with Apps2Samsung). On Windows, open `cmd` and run `ipconfig`: it's the "IPv4 Address". The installer of Method 1 also shows it
    <br />![5.png](https://raw.githubusercontent.com/jhassan8/crunchyroll-tizen/master/.github/GUIDES/imgs/5.png)
    ![6.png](https://raw.githubusercontent.com/jhassan8/crunchyroll-tizen/master/.github/GUIDES/imgs/6.png)
2. Turn on [Developer Mode](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html) on the TV
    - Open Apps
    - Press 1, 2, 3, 4, 5 on the remote
    - Turn Developer Mode on
    - In Host PC IP, enter the IP address from step 1
    - Press OK and restart the TV (hold the power button until it turns off and on again)
    <br />![7.png](https://raw.githubusercontent.com/jhassan8/crunchyroll-tizen/master/.github/GUIDES/imgs/7.png)
3. Get the IP address of the TV: Settings > General > Network > Network Status > IP Settings
    <br />![8.png](https://raw.githubusercontent.com/jhassan8/crunchyroll-tizen/master/.github/GUIDES/imgs/8.png)
    ![9.png](https://raw.githubusercontent.com/jhassan8/crunchyroll-tizen/master/.github/GUIDES/imgs/9.png)

### Method 1: Installer (recommended)

Nothing else to install: the installer uses Samsung's `sdb` tool if you already have it, or downloads the official one from download.tizen.org.

1. Download `crunchyroll_<version>.zip` from [releases](https://github.com/jhassan8/crunchyroll-tizen/releases) and unzip it
2. Open the installer:
    - **Windows 10 or 11:** double-click `install_windows.bat`. If Windows asks for confirmation, choose **Run** (or **More info** > **Run anyway**)
    - **Linux:** open the unzipped folder, right-click an empty space and choose **Open in Terminal**. Type `bash install_linux.sh` and press Enter
    - **macOS:** right-click the unzipped folder and choose **New Terminal at Folder** (under **Services**). Type `bash install_linux.sh` and press Enter
3. Type the TV's IP address when the installer asks for it and press Enter
4. Wait until it says "Crunchyroll is installed": the app opens on the TV. You can add it to Home from Apps
    <br />![11.png](https://raw.githubusercontent.com/jhassan8/crunchyroll-tizen/master/.github/GUIDES/imgs/11.png)

### Method 2: Apps2Samsung

[Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) is a free app for Windows, macOS, Linux and Android that installs apps on Samsung TVs. It's a separate project, not part of this one.

1. Download `crunchyroll_<version>.zip` from [releases](https://github.com/jhassan8/crunchyroll-tizen/releases) and unzip it
2. Install [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung/releases) and open it
3. Select your TV
4. Press **Install a file...** and choose `crunchyroll_online.wgt` from the unzipped folder

Apps2Samsung signs the app with its own certificate. If Crunchyroll is already on the TV from another method, uninstall it first.

### Method 3: Samsung's Tizen SDK (VS Code)

If you already have Samsung's Tizen extension for VS Code, you can install with its tools. On Windows they are in `%USERPROFILE%\.tizen-extension-platform\server\sdktools\data\tools`:

```powershell
$tools = "$env:USERPROFILE\.tizen-extension-platform\server\sdktools\data\tools"

& "$tools\sdb.exe" connect TV_IP:26101
& "$tools\tizen-core\tz.exe" install -e "TV_IP:26101" -p "FULL_PATH_TO\crunchyroll_online.wgt"
```

It's done when it prints `install completed`. Thanks to [@ashishnex007](https://github.com/jhassan8/crunchyroll-tizen/issues/122) for these steps.

### Troubleshooting

- **Can't connect to the TV:** check that Host PC IP in Developer Mode is your computer's current IP, that both are on the same network, and restart the TV after changing it.
- **"author certificate not match":** Crunchyroll is already on the TV from another installer. Uninstall it from the TV (Apps > Crunchyroll > Delete) and install again. Method 1 offers to do it for you.
- **"Bad CPU type in executable" on a Mac:** Samsung's `sdb` is built for Intel Macs. Install [Rosetta 2](https://support.apple.com/en-us/102527) and run the installer again.
- **Anything else:** [open an issue](https://github.com/jhassan8/crunchyroll-tizen/issues) with the installer's output.

## WEBOS Installation (pending)
