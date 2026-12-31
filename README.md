# Crunchyroll for TIZEN [![PayPal donate](https://www.paypalobjects.com/en_US/i/btn/btn_donate_SM.gif)](https://www.paypal.com/donate/?hosted_button_id=SLLWEKD6QD5UJ)

Unofficial Crunchyroll client for Samsung Smart TVs (Tizen). It also runs on LG TVs (webOS) and on Linux (Electron).

**[Installation guide](.github/GUIDES/INSTALL.md)** · **[Download the latest release](https://github.com/jhassan8/crunchyroll-tizen/releases/latest)**

> This project is not affiliated with Crunchyroll. Crunchyroll now has an official app in the Samsung store. This one is an independent, open source alternative. A Crunchyroll account is required, and premium content needs a premium account.

![layouts.gif](https://raw.githubusercontent.com/jhassan8/crunchyroll-tizen/master/layouts.gif)

- [Installation](#Installation)
  - [Linux Install](#Linux-Install)
- [Manual Build](#Features)
- [Development](#Development-build-from-source))
- [LG webOS](#LG-webOS)
- [Linux App](#Linux-App)
  - [Troubleshooting (Linux)](#troubleshooting-linux)
- [Issues and contributions](#Issues-and-contributions)

## Installation

1. Download `crunchyroll_<version>.zip` from the [latest release](https://github.com/jhassan8/crunchyroll-tizen/releases/latest)
2. Follow the [installation guide](.github/GUIDES/INSTALL.md). There are three ways to install:
    - **Installer** (recommended): run it, type the TV's IP address and it's done. No Tizen Studio needed
    - **[Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung)**: an app for Windows, macOS, Linux and Android
    - **Samsung's Tizen SDK** for VS Code

The online version updates itself, so you only install it once. For LG TVs and Linux, see [LG webOS](#lg-webos) and [Linux App](#linux-app-experimental).

### Linux Install

Download the latest AppImage from releases, and install it via an AppImage manager like [GearLever](https://flathub.org/en/apps/it.mijorus.gearlever).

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

## Development (build from source)

For changing the app and testing it on a TV. To just install it, use the [installation guide](.github/GUIDES/INSTALL.md).

Required: npm and [Tizen Studio](https://developer.tizen.org/development/tizen-studio/download) (its CLI packages and signs the app), with the TV connected in Device Manager (developer mode on).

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

## Linux App

The Linux AppImage has been tested on a few distros so far, including:

- Official SteamOS
- Bazzite

It should also work on other distros that can run AppImages.

Required: npm

- Run:

```bash
npm run electron-run
```

There is no hot reloading, so run it again to see changes.

- Build:

```bash
npm run electron-build
```

This creates an AppImage in the `electron/dist` directory.

## Troubleshooting (Linux)

If videos fail to load, try deleting your config directory and restarting the app.

To delete the config directory, run the following in terminal:

```
rm -rf $HOME/.config/Crunchyroll
```

## Issues and contributions

Report bugs and ideas in [issues](https://github.com/jhassan8/crunchyroll-tizen/issues). Pull requests are welcome.
