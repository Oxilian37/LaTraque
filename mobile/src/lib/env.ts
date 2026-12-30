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

/**
 * Adresse utilisée par l'app. En release, c'est toujours celle de la compilation :
 * une ancienne adresse enregistrée sur l'appareil ne peut plus bloquer la connexion.
 * En développement, EXPO_PUBLIC_SERVER_URL passe devant, sinon l'adresse enregistrée est gardée.
 */
export function resolveServer(saved: unknown) {
  if (!__DEV__ || process.env.EXPO_PUBLIC_SERVER_URL) return DEFAULT_SERVER;
  return typeof saved === 'string' && saved.trim() ? saved : DEFAULT_SERVER;
}
