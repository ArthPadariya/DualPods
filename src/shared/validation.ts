import { z } from 'zod'

export const startSyncRequestSchema = z.object({
  deviceIds: z.tuple([z.string().min(1), z.string().min(1)]),
  mode: z.enum(['music', 'movie', 'calibration']),
  manualOffsetMs: z.record(z.number()).optional()
})
