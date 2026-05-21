import type { AudioEndpoint, StartSyncRequest } from '../../../shared/contracts'
import { isRoutablePlaybackEndpoint } from './audioEndpointRouting'

export interface OutputRoute {
  primary: AudioEndpoint
  secondary: AudioEndpoint
  endpoints: [AudioEndpoint, AudioEndpoint]
}

export class OutputDeviceRouter {
  selectRoute(request: StartSyncRequest, endpoints: AudioEndpoint[]): OutputRoute {
    const selected = request.deviceIds.map((id) => endpoints.find((endpoint) => endpoint.id === id))

    if (!selected[0] || !selected[1]) {
      throw new Error('Select two active Windows playback endpoints before starting synchronization.')
    }

    const [primary, secondary] = selected as [AudioEndpoint, AudioEndpoint]

    if (primary.id === secondary.id) {
      throw new Error('Select two different playback endpoints.')
    }

    for (const endpoint of [primary, secondary]) {
      if (!isRoutablePlaybackEndpoint(endpoint)) {
        const profile = endpoint.profile === 'handsFree' ? 'Hands-Free AG' : endpoint.profile ?? 'unknown'
        throw new Error(`${endpoint.name} is not a routable stereo playback endpoint. Current state: ${endpoint.state}, profile: ${profile}.`)
      }
    }

    return {
      primary,
      secondary,
      endpoints: [primary, secondary]
    }
  }
}
