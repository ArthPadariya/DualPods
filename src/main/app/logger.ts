import log from 'electron-log/main'
import { app } from 'electron'

log.initialize()
log.transports.file.level = 'info'
log.transports.console.level = process.env.NODE_ENV === 'development' ? 'debug' : 'info'

if (app.isPackaged) {
  log.transports.file.fileName = 'dualpods.log'
}

export const logger = log
