import { AppState, Platform, Vibration } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Haptics from 'expo-haptics';
import type { AlertKind, GameEvent } from '@shared/protocol';
import { audio } from './audio';
import type { Note } from './audioTypes';

const CHANNEL = 'alertes';
type Spec = { notes: Note[]; vib: number[]; lock: boolean };
const S: Record<AlertKind, Spec> = {
  huntStart: { notes: [[440, 0.15], [554, 0.15], [659, 0.35]], vib: [0, 300, 100, 300], lock: true },
  scan: { notes: [[1200, 0.08], [0, 0.08], [1200, 0.08]], vib: [0, 120], lock: true },
  shrinkSoon: { notes: [[600, 0.2], [450, 0.3]], vib: [0, 250, 100, 250], lock: true },
  shrink: { notes: [[600, 0.15], [450, 0.15], [300, 0.4]], vib: [0, 500], lock: true },
  approach: { notes: [[880, 0.12], [0, 0.06], [880, 0.12], [0, 0.06], [880, 0.12]], vib: [0, 200, 80, 200, 80, 200], lock: true },
  heat: { notes: [[500, 0.1], [700, 0.15]], vib: [0, 100], lock: false },
  contact: { notes: [[988, 0.15], [740, 0.15], [988, 0.15], [740, 0.15], [988, 0.3]], vib: [0, 500, 150, 500, 150, 500], lock: true },
  contactEnd: { notes: [[500, 0.15], [350, 0.3]], vib: [0, 200], lock: true },
  shield: { notes: [[523, 0.12], [659, 0.12], [784, 0.25]], vib: [0, 150, 80, 300], lock: true },
  captured: { notes: [[392, 0.2], [330, 0.2], [262, 0.4]], vib: [0, 400], lock: true },
  converted: { notes: [[330, 0.15], [494, 0.3]], vib: [0, 300], lock: true },
  outOfZone: { notes: [[300, 0.25], [0, 0.1], [300, 0.25]], vib: [0, 600], lock: true },
  power: { notes: [[660, 0.08], [990, 0.08], [1320, 0.15]], vib: [0, 80], lock: false },
  trap: { notes: [[1400, 0.06], [700, 0.2]], vib: [0, 250], lock: true },
  end: { notes: [[523, 0.15], [659, 0.15], [784, 0.15], [1047, 0.5]], vib: [0, 300, 100, 300, 100, 600], lock: true },
  info: { notes: [], vib: [], lock: false },
};

export async function setupAlerts() {
  if (Platform.OS === 'web') return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Alertes de jeu', importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 300, 150, 300], enableVibrate: true,
      });
    }
  } catch {}
}

export async function requestAlerts() {
  if (Platform.OS === 'web') return;
  try { await setupAlerts(); await Notifications.requestPermissionsAsync(); } catch {}
}

export function tap() {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
}

export function fireAlert(e: GameEvent, muted: boolean) {
  const s = S[e.kind] ?? S.info;
  if (!muted && s.notes.length) audio.tone(s.notes);
  if (s.vib.length && (Platform.OS !== 'web' || 'vibrate' in navigator)) {
    if (Platform.OS === 'ios') {
      Haptics.notificationAsync(s.lock ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (e.kind === 'contact' || e.kind === 'approach') Vibration.vibrate(s.vib);
    } else Vibration.vibrate(s.vib);
  }
  if (Platform.OS !== 'web' && s.lock && AppState.currentState !== 'active') {
    Notifications.scheduleNotificationAsync({
      content: { title: 'La Traque', body: e.text, sound: !muted },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
    }).catch(() => {});
  }
}

export function clearAlerts() {
  if (Platform.OS !== 'web') Notifications.dismissAllNotificationsAsync().catch(() => {});
}
