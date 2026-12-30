import { Platform } from 'react-native';

/** La simulation GPS n'existe que dans les builds de développement. */
export const SIM_ALLOWED = __DEV__ || process.env.EXPO_PUBLIC_ALLOW_SIM === '1';

function defaultServer() {
  if (process.env.EXPO_PUBLIC_SERVER_URL) return process.env.EXPO_PUBLIC_SERVER_URL;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const { protocol, hostname, host, port } = window.location;
    if (__DEV__ || port === '8081') return `${protocol === 'https:' ? 'wss' : 'ws'}://${hostname}:8787/ws`;
    return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws`;
  }
  return Platform.OS === 'android' ? 'ws://10.0.2.2:8787/ws' : 'ws://localhost:8787/ws';
}
export const DEFAULT_SERVER = defaultServer();

export const TILE_URL = process.env.EXPO_PUBLIC_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = process.env.EXPO_PUBLIC_TILE_ATTRIBUTION || '© les contributeurs OpenStreetMap';

export function normalizeServer(input: string) {
  let u = input.trim().replace(/\/+$/, '');
  if (!u) return DEFAULT_SERVER;
  u = u.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
  if (!/^wss?:\/\//.test(u)) u = `wss://${u}`;
  return u.endsWith('/ws') ? u : `${u}/ws`;
}
