# Crunchyroll for TIZEN [![PayPal donate](https://www.paypalobjects.com/en_US/i/btn/btn_donate_SM.gif)](https://www.paypal.com/donate/?hosted_button_id=SLLWEKD6QD5UJ)

Unofficial Crunchyroll client for Samsung Smart TVs (Tizen). It also runs on LG TVs (webOS) and on Linux (Electron).

> This project is not affiliated with Crunchyroll. Crunchyroll now has an official app in the Samsung store. This one is an independent, open source alternative. A Crunchyroll account is required, and premium content needs a premium account.

![layouts.gif](https://raw.githubusercontent.com/jhassan8/crunchyroll-tizen/master/layouts.gif)

## Features

- Sign in with a QR code, an activation code or your email, and pick a profile
- Home from the current Crunchyroll feed: featured title, continue watching, recommendations and simulcasts
- Series details with related titles, seasons and episodes in your audio language
- Player with audio and subtitle selection, seek thumbnails, skip intro, recap, credits and preview, and auto next episode
- My List and History (remove a title or clear it all)
- Search with filters and popular titles
- Browse by genre and by simulcast season
- Settings for languages, subtitle size and background, video quality and playback
- Online version: the app updates itself, no need to reinstall

## [Installation with Installer (Recommended)](https://github.com/jhassan8/crunchyroll-tizen/blob/master/.github/GUIDES/INSTALL.md)

## Installation with IDE

1. Install [Tizen Studio](https://developer.tizen.org/development/tizen-studio/download)
2. In Package Manager install "Extension SDK" -> "TV extension <version>"
3. Clone repository ```git clone https://github.com/jhassan8/crunchyroll-tizen```
4. Open project ("File" -> "Open Project From File System" -> "Directory") and select project folder
5. On the TV, enable [developer mode](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html)
    - Open Samsung Apps
    - Press buttons 1, 2, 3, 4, 5
    - Enable developer Mode
    - Enter the IP address of the PC with Tizen Studio
6. Open "Device manager" -> ("Remote Device" -> "Scan") and select your device
7. Right click on the project ("Run as" -> "Tizen Web Application"). If the option does not appear:
    - Right click on the project
    - Configure
    - Convert To Tizen Project
8. The app opens on the TV and will be installed.

## Installation with NPM

Required: npm, and the TV connected in Tizen Studio's Device Manager (developer mode on).

Versions: online (updates itself from the CDN) and offline (no updates).

1. Add the Tizen tools to your PATH
    - Linux: ```export PATH=$PATH:<your_tizen_path>/tizen-studio/tools/ide/bin:<your_tizen_path>/tizen-studio/tools```
    - Windows: ```set PATH=%PATH%;<your_tizen_path>\tizen-studio\tools\ide\bin;<your_tizen_path>\tizen-studio\tools```
2. Install build dependencies: ```npm install```
3. In the project folder run:
    - online: ```npm run tizen-start-online --tv=<name_of_tv_in_device_manager>```
    - offline: ```npm run tizen-start --tv=<name_of_tv_in_device_manager>```

## LG webOS

Required: npm and the [webOS CLI](https://webostv.developer.lge.com/develop/tools/cli-installation) with the TV set up in developer mode.

1. Install build dependencies: ```npm install```
2. Build: ```npm run webos-build-online``` (or ```npm run webos-build``` for the offline version)
3. Package, install and run: ```npm run webos-package && npm run webos-install && npm run webos-run```

## Linux App (experimental)

Required: npm.

- Run: ```npm run electron-run```. There is no hot reloading, so run it again to see changes.
- Build: ```npm run electron-build```. This creates an AppImage in the `electron/dist` directory.

## Issues and contributions

Report bugs and ideas in [issues](https://github.com/jhassan8/crunchyroll-tizen/issues). Pull requests are welcome.
