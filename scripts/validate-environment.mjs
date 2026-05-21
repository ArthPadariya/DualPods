import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const checks = []
const machinePath = process.env.Path || process.env.PATH || ''
let refreshedPath = machinePath

try {
  const userPath = execFileSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    "[Environment]::GetEnvironmentVariable('Path','User') + ';' + [Environment]::GetEnvironmentVariable('Path','Machine')"
  ], { encoding: 'utf8', windowsHide: true }).trim()
  refreshedPath = `${machinePath};${userPath}`
} catch {
  refreshedPath = machinePath
}

function available(command, args = ['--version']) {
  try {
    execFileSync(command, args, { stdio: 'ignore', windowsHide: true })
    return true
  } catch {
    return false
  }
}

function availableWithRefreshedPath(command, args = ['--version']) {
  try {
    execFileSync(command, args, { stdio: 'ignore', windowsHide: true, env: { ...process.env, Path: refreshedPath, PATH: refreshedPath } })
    return true
  } catch {
    return false
  }
}

function availableOnPath(command) {
  return available('where.exe', [command]) || available(command, ['--version'])
}

function visualStudioCppToolsAvailable() {
  if (available('where.exe', ['cl.exe'])) return true

  const candidateRoots = [
    'C:\\Program Files\\Microsoft Visual Studio\\18\\Community\\VC\\Tools\\MSVC',
    'C:\\Program Files\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Tools\\MSVC',
    'C:\\Program Files\\Microsoft Visual Studio\\2022\\Community\\VC\\Tools\\MSVC'
  ]

  for (const candidateRoot of candidateRoots) {
    try {
      if (!existsSync(candidateRoot)) continue
      for (const version of readdirSync(candidateRoot)) {
        const compiler = join(candidateRoot, version, 'bin', 'Hostx64', 'x64', 'cl.exe')
        if (existsSync(compiler)) return true
      }
    } catch {
      // Continue to vswhere fallback below.
    }
  }

  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
  const vswhere = join(programFilesX86, 'Microsoft Visual Studio', 'Installer', 'vswhere.exe')
  if (!existsSync(vswhere)) return false

  try {
    const installationPath = execFileSync(vswhere, [
      '-latest',
      '-products',
      '*',
      '-requires',
      'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
      '-property',
      'installationPath'
    ], { encoding: 'utf8', windowsHide: true }).trim()

    return installationPath.length > 0
  } catch {
    return false
  }
}

function add(id, ok, detail, remediation) {
  checks.push({ id, ok, detail, remediation })
}

add('node', Number(process.versions.node.split('.')[0]) >= 20, `Node ${process.versions.node}`, 'Install Node.js 20 or newer.')
add('npm', availableOnPath('npm') || availableOnPath('npm.cmd'), 'npm CLI', 'Install npm with Node.js.')
add('python', available('python', ['--version']), 'Python for node-gyp', 'Install Python 3.10+ and add it to PATH.')
add(
  'node-gyp',
  availableOnPath('node-gyp') || existsSync(join(root, 'node_modules', '.bin', 'node-gyp.cmd')),
  'node-gyp native compiler runner',
  'Run npm install.'
)
add('msvc', visualStudioCppToolsAvailable(), 'MSVC C++ Build Tools', 'Run scripts/windows/install-build-tools.ps1 from an elevated PowerShell.')
add('ffmpeg', availableWithRefreshedPath('ffmpeg', ['-version']) || existsSync(join(root, 'resources', 'ffmpeg', 'ffmpeg.exe')), 'FFmpeg codec/diagnostic tool', 'Run setup.ps1 or place ffmpeg.exe in resources/ffmpeg.')

const nativeBuilt = existsSync(join(root, 'native', 'dualpods-win32', 'build', 'Release', 'dualpods_win32.node'))
add('native-win32', nativeBuilt, 'DualPods native Windows module', 'Run npm run rebuild:native after installing Visual Studio C++ Build Tools.')

const failedHard = checks.filter((check) => !check.ok && ['node', 'npm'].includes(check.id))
const warnings = checks.filter((check) => !check.ok && !['node', 'npm'].includes(check.id))

for (const check of checks) {
  const marker = check.ok ? 'OK' : 'WARN'
  console.log(`[${marker}] ${check.id}: ${check.detail}`)
  if (!check.ok && check.remediation) console.log(`       ${check.remediation}`)
}

if (warnings.length > 0) {
  console.log('')
  console.log('DualPods can open in degraded mode, but native Bluetooth/WASAPI sync requires all warnings to be resolved.')
}

if (failedHard.length > 0) process.exit(1)
