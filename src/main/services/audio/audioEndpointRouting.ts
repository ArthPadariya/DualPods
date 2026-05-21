import type { AudioEndpoint, AudioEndpointProfile, BluetoothAudioDevice } from '../../../shared/contracts'

const handsFreePattern = /\b(hands[- ]?free|handsfree|headset earphone|ag audio|telephony|communications?)\b/i
const stereoPattern = /\b(stereo|a2dp|headphones?|earbuds?)\b/i
const bluetoothPattern = /\b(bluetooth|bthenum|a2dp|hands[- ]?free|handsfree|airpods?|airdope|buds)\b/i

function deviceAddressFromEndpointId(id: string): string | undefined {
  const match = id.match(/(?:[&#\\_]|^)([0-9a-f]{12})(?:[&#\\_]|$)/i)
  return match?.[1]?.toUpperCase()
}

export function classifyAudioEndpoint(endpoint: Pick<AudioEndpoint, 'flow' | 'id' | 'isBluetooth' | 'name' | 'state'>): AudioEndpointProfile {
  const searchable = `${endpoint.name} ${endpoint.id}`
  if (handsFreePattern.test(searchable)) return 'handsFree'
  if (endpoint.flow === 'capture') return 'communications'
  if (endpoint.isBluetooth || bluetoothPattern.test(searchable)) return stereoPattern.test(searchable) ? 'stereo' : 'unknown'
  return stereoPattern.test(searchable) ? 'local' : 'unknown'
}

export function normalizeAudioEndpoint(endpoint: AudioEndpoint): AudioEndpoint {
  const profile = endpoint.profile ?? classifyAudioEndpoint(endpoint)
  const isBluetooth = endpoint.isBluetooth || bluetoothPattern.test(`${endpoint.name} ${endpoint.id}`)
  const routable = endpoint.flow === 'render' && endpoint.state === 'active' && isBluetooth && profile === 'stereo'

  return {
    ...endpoint,
    isBluetooth,
    deviceAddress: endpoint.deviceAddress ?? deviceAddressFromEndpointId(endpoint.id),
    profile,
    routable
  }
}

export function isActivePlaybackEndpoint(endpoint: AudioEndpoint): boolean {
  return endpoint.flow === 'render' && endpoint.state === 'active'
}

export function isRoutablePlaybackEndpoint(endpoint: AudioEndpoint): boolean {
  return isActivePlaybackEndpoint(endpoint) && endpoint.isBluetooth && endpoint.profile === 'stereo' && endpoint.routable
}

export function bluetoothDeviceFromEndpoint(endpoint: AudioEndpoint): BluetoothAudioDevice {
  return {
    id: endpoint.id,
    name: endpoint.name,
    address: endpoint.deviceAddress,
    paired: endpoint.isBluetooth,
    connected: endpoint.state === 'active',
    audioEndpointId: endpoint.id,
    endpointState: endpoint.state,
    endpointFlow: endpoint.flow,
    profile: endpoint.profile ?? 'unknown',
    routable: endpoint.routable,
    codec: endpoint.profile === 'stereo' ? 'unknown' : undefined
  }
}

export function playbackDevicesFromEndpoints(endpoints: AudioEndpoint[]): BluetoothAudioDevice[] {
  return endpoints
    .filter((endpoint) => endpoint.flow === 'render' && endpoint.profile !== 'handsFree' && endpoint.profile !== 'communications')
    .map(bluetoothDeviceFromEndpoint)
    .sort((left, right) => {
      const leftScore = Number(left.connected) * 4 + Number(left.routable) * 2 + Number(left.profile === 'stereo')
      const rightScore = Number(right.connected) * 4 + Number(right.routable) * 2 + Number(right.profile === 'stereo')
      return rightScore - leftScore || left.name.localeCompare(right.name)
    })
}
