# DualPods

DualPods is an Electron + React Windows desktop application for synchronized Bluetooth audio playback across two earbuds/headphones.

## Start

```powershell
.\install.bat
npm run dev
```

## Build

```powershell
npm run build
npm run package:dir
npm run package
```

The unpacked executable is generated at:

```text
release\win-unpacked\DualPods.exe
```

## Native Windows requirements

The app opens in degraded mode without the native module, but real synchronized output requires:

- Visual Studio C++ Build Tools
- Windows SDK
- FFmpeg
- `native/dualpods-win32` rebuilt with `npm run rebuild:native`
- A signed virtual audio driver for independent per-device render streams

Read [docs/SETUP.md](docs/SETUP.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
