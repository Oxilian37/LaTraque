import type { LatLng } from '@shared/geo';

type Sink = (p: LatLng) => void | Promise<void>;
let sink: Sink | null = null;
let id: number | null = null;
let granted = false;
const ll = (p: GeolocationPosition) => ({ lat: p.coords.latitude, lng: p.coords.longitude });

export function setLocationSink(s: Sink) { sink = s; }
export async function hasLocation() {
  try { granted = (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch {}
  return granted;
}
export function currentPosition(): Promise<LatLng | null> {
  return new Promise((res) => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition((p) => { granted = true; res(ll(p)); }, () => res(null), { enableHighAccuracy: true, timeout: 10000 });
  });
}
export async function requestLocation(): Promise<'ok' | 'denied' | 'settings'> {
  return (await currentPosition()) ? 'ok' : 'denied';
}
export async function startTracking(_everyMs: number, _minDistance: number) {
  if (id !== null || !navigator.geolocation) return;
  id = navigator.geolocation.watchPosition((p) => sink?.(ll(p)), () => {}, { enableHighAccuracy: true });
}
export async function stopTracking() {
  if (id !== null) navigator.geolocation.clearWatch(id);
  id = null;
}
