import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { EnvironmentCheck } from '../../shared/contracts'
import type { NativeLoadResult } from '../../shared/native'

const execFileAsync = promisify(execFile)

async function commandAvailable(command: string, args: string[] = ['--version']): Promise<boolean> {
  try {
    await execFileAsync(command, args, { windowsHide: true, timeout: 8000 })
    return true
  } catch {
    return false
  }
}

async function powershell(command: string): Promise<string> {
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
    { windowsHide: true, timeout: 15000 }
  )
  return stdout.trim()
}

async function visualStudioCppToolsAvailable(): Promise<boolean> {
  if (await commandAvailable('where.exe', ['cl.exe'])) return true

  const vswhere = join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe')
  if (!existsSync(vswhere)) return false

  try {
    const { stdout } = await execFileAsync(vswhere, [
      '-latest',
      '-products',
      '*',
      '-requires',
      'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
      '-property',
      'installationPath'
    ], { windowsHide: true, timeout: 8000 })

    return stdout.trim().length > 0
  } catch {
    return false
  }
}

export class EnvironmentValidator {
  constructor(private readonly native: NativeLoadResult) {}

  async validate(): Promise<EnvironmentCheck[]> {
    const checks: EnvironmentCheck[] = []
    const isWindows = process.platform === 'win32'

    checks.push({
      id: 'windows',
      label: 'Windows runtime',
      state: isWindows ? 'ready' : 'unsupported',
      detail: isWindows ? 'Running on Windows.' : 'DualPods requires Windows because WASAPI and native Bluetooth APIs are Windows-specific.'
    })

    const nodeGypReady = await commandAvailable('node-gyp', ['--version']) || existsSync(join(process.cwd(), 'node_modules', '.bin', 'node-gyp.cmd'))
    checks.push({
      id: 'node-gyp',
      label: 'Native module toolchain',
      state: nodeGypReady ? 'ready' : 'missing',
      detail: nodeGypReady ? 'node-gyp is available.' : 'node-gyp is required to compile the WASAPI/Bluetooth native module.',
      remediation: 'Run npm install, then install Visual Studio C++ Build Tools with Desktop development with C++ workload.'
    })

    const compilerReady = await visualStudioCppToolsAvailable()
    checks.push({
      id: 'msvc',
      label: 'Visual Studio C++ Build Tools',
      state: compilerReady ? 'ready' : 'missing',
      detail: compilerReady ? 'MSVC C++ Build Tools are installed.' : 'MSVC C++ Build Tools were not found.',
      remediation: 'Run scripts/windows/install-build-tools.ps1 from an elevated PowerShell.'
    })

    const pythonReady = await commandAvailable('python', ['--version'])
    checks.push({
      id: 'python',
      label: 'Python for native compilation',
      state: pythonReady ? 'ready' : 'missing',
      detail: pythonReady ? 'Python is available.' : 'Python is required by node-gyp.',
      remediation: 'Install Python 3.10+ and ensure python.exe is on PATH.'
    })

    const ffmpegBundled = existsSync(join(process.cwd(), 'resources', 'ffmpeg', 'ffmpeg.exe'))
    const ffmpegPathReady = await commandAvailable('ffmpeg', ['-version'])
    checks.push({
      id: 'ffmpeg',
      label: 'FFmpeg',
      state: ffmpegBundled || ffmpegPathReady ? 'ready' : 'missing',
      detail: ffmpegBundled
        ? 'Bundled FFmpeg found in resources/ffmpeg.'
        : ffmpegPathReady
          ? 'FFmpeg is available on PATH.'
          : 'FFmpeg was not found. It is used for diagnostics, capture dumps, and codec analysis.',
      remediation: 'Run setup.ps1 to install FFmpeg through winget or place ffmpeg.exe in resources/ffmpeg.'
    })

    let bluetoothService = false
    try {
      const status = await powershell('(Get-Service bthserv -ErrorAction Stop).Status')
      bluetoothService = status.toLowerCase() === 'running'
    } catch {
      bluetoothService = false
    }

    checks.push({
      id: 'bluetooth-service',
      label: 'Bluetooth Support Service',
      state: bluetoothService ? 'ready' : 'missing',
      detail: bluetoothService ? 'Windows Bluetooth service is running.' : 'Windows Bluetooth service is not running or unavailable.',
      remediation: 'Start the Bluetooth Support Service and verify the laptop has a Bluetooth adapter.'
    })

    checks.push({
      id: 'native-win32',
      label: 'DualPods native Windows engine',
      state: this.native.module ? 'ready' : 'missing',
      detail: this.native.module
        ? `Loaded native module${this.native.path ? ` from ${this.native.path}` : ''}.`
        : this.native.error?.message ?? 'Native module is unavailable.',
      remediation: 'Install MSVC Build Tools, then run npm run rebuild:native.'
    })

    return checks
  }
}
