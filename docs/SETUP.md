# DualPods Setup

## One-click development setup

Run:

```powershell
.\install.bat
```

Or:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```

## Required Windows components

- Windows 10/11 with Bluetooth Support Service enabled
- Node.js 20+
- Python 3.10+
- Visual Studio 2022 Build Tools with Desktop development with C++
- Windows 11 SDK
- FFmpeg on PATH or `resources\ffmpeg\ffmpeg.exe`

Install Build Tools:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\windows\install-build-tools.ps1
```

Then rebuild the native module:

```powershell
npm run rebuild:native
```

## Commands

```powershell
npm run dev
npm run build
npm run package
```

## Troubleshooting

`cl.exe was not found`: reopen a Developer PowerShell for VS 2022, or install Build Tools with the script above.

`node-gyp could not find any Visual Studio installation`: install the C++ workload, then run `npm config set msvs_version 2022` if multiple Visual Studio versions are installed.

`dualpods_win32.node was not found`: run `npm run rebuild:native` after `npm install`.

`Electron Builder cannot create symbolic link while unpacking winCodeSign`: this project sets `win.signAndEditExecutable=false` for local unsigned packaging. For production signing, enable Windows Developer Mode or run packaging from an elevated terminal with a real signing certificate configured.

`FFmpeg was not found`: run `setup.ps1`, install `Gyan.FFmpeg` with winget, or place `ffmpeg.exe` in `resources\ffmpeg`.

`Bluetooth service is not running`: start Windows Bluetooth Support Service and ensure the laptop Bluetooth adapter is enabled.

## Audio routing note

Windows does not provide a stable public user-mode API for arbitrary dual Bluetooth A2DP sink rendering with per-device drift correction. Production synchronized output requires a signed virtual audio driver plus a WASAPI render graph. This repository includes the app architecture, validation, real Windows enumeration, and native module boundary for that driver-backed engine.
