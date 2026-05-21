# DualPods Architecture

DualPods is split into four layers:

- Renderer: React/Tailwind UI for dashboards, pairing, calibration, monitoring, and settings.
- Main process: Electron lifecycle, logging, crash handling, IPC, service orchestration.
- Services: Bluetooth discovery, environment validation, profile persistence, audio engine coordination.
- Native Windows module: N-API bridge for WASAPI, SetupAPI Bluetooth enumeration, and the future driver-backed synchronized renderer.

## Current native capabilities

- WASAPI endpoint enumeration through `IMMDeviceEnumerator`
- Bluetooth device enumeration through Windows SetupAPI
- Native failure boundaries for pairing, WASAPI loopback capture, synchronized render, and latency calibration until the driver package is installed

## Synchronization design

The production render path is designed around:

- WASAPI loopback capture from the default render device
- Independent per-device render clients
- Jitter-aware latency windows
- Test-pulse calibration
- Adaptive delay correction
- Drift estimation in parts per million
- Device profile persistence for warm starts

The TypeScript `LatencyController` contains the rolling correction math used by telemetry and will be fed by native calibration samples once the driver-backed render graph is available.
