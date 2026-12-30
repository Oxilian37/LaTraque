import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import type { LatLng } from '@shared/geo';

const TASK = 'la-traque-gps';
type Sink = (p: LatLng) => void | Promise<void>;
let sink: Sink | null = null;
let watch: Location.LocationSubscription | null = null;
let running = false;

export function setLocationSink(s: Sink) { sink = s; }

// Doit être défini au chargement du module pour survivre en arrière-plan.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  const l = data.locations[data.locations.length - 1];
  await sink?.({ lat: l.coords.latitude, lng: l.coords.longitude });
});

export async function hasLocation() {
  try {
    const [fg, bg] = await Promise.all([Location.getForegroundPermissionsAsync(), Location.getBackgroundPermissionsAsync()]);
    return fg.granted && bg.granted;
  } catch { return false; }
}

export async function requestLocation(): Promise<'ok' | 'denied' | 'settings'> {
  try {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (!fg.granted) return fg.canAskAgain ? 'denied' : 'settings';
    const bg = await Location.requestBackgroundPermissionsAsync();
    return bg.granted ? 'ok' : 'settings';
  } catch { return 'denied'; }
}

export async function currentPosition(): Promise<LatLng | null> {
  try {
    const l = (await Location.getLastKnownPositionAsync({ maxAge: 60000 })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { lat: l.coords.latitude, lng: l.coords.longitude };
  } catch { return null; }
}

export async function startTracking(everyMs: number, minDistance: number) {
  if (running) return;
  running = true;
  currentPosition().then((p) => { if (p && running) sink?.(p); });
  try {
    await Location.startLocationUpdatesAsync(TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: everyMs,
      distanceInterval: minDistance,
      activityType: Location.ActivityType.Fitness,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'La Traque',
        notificationBody: 'Partie en cours : ta position est suivie.',
        notificationColor: '#C8F560',
        killServiceOnDestroy: false,
      },
    });
  } catch (e) {
    console.warn('GPS arrière-plan indisponible', e);
    watch = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: everyMs, distanceInterval: minDistance }, (l) => {
      sink?.({ lat: l.coords.latitude, lng: l.coords.longitude });
    }).catch(() => null);
  }
}

export async function stopTracking() {
  running = false;
  watch?.remove();
  watch = null;
  try { if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK); } catch {}
}
