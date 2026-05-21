/// <reference types="vite/client" />

import type { DualPodsApi } from '../../shared/contracts'

declare global {
  interface Window {
    dualpods?: DualPodsApi
  }
}
