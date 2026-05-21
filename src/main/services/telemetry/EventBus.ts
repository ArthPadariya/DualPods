import { EventEmitter } from 'node:events'
import type { EngineSnapshot } from '../../../shared/contracts'

export class EventBus extends EventEmitter {
  emitSnapshot(snapshot: EngineSnapshot): void {
    this.emit('snapshot', snapshot)
  }

  onSnapshot(callback: (snapshot: EngineSnapshot) => void): () => void {
    this.on('snapshot', callback)
    return () => this.off('snapshot', callback)
  }
}
