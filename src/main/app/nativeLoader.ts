import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { NativeLoadResult } from '../../shared/native'
import { logger } from './logger'

const require = createRequire(import.meta.url)

export function loadNativeDualPodsModule(): NativeLoadResult {
  const candidatePaths = [
    join(process.cwd(), 'native', 'dualpods-win32', 'build', 'Release', 'dualpods_win32.node'),
    app.isPackaged
      ? join(process.resourcesPath, 'native', 'dualpods-win32', 'build', 'Release', 'dualpods_win32.node')
      : ''
  ].filter(Boolean)

  for (const nativePath of candidatePaths) {
    if (!existsSync(nativePath)) continue

    try {
      return { module: require(nativePath), path: nativePath }
    } catch (error) {
      logger.error('Native module failed to load', { nativePath, error })
      return { error: error as Error, path: nativePath }
    }
  }

  const error = new Error('dualpods_win32.node was not found. Run npm run rebuild:native after installing Visual Studio C++ Build Tools.')
  logger.warn(error.message)
  return { error }
}
