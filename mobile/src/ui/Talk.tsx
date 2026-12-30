import { useEffect } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { audio } from '../lib/audio';
import { saveProfile, startTalking, stopTalking, toast, useApp } from '../lib/store';
import { Icon } from './Icon';
import { C, Row, T, alpha } from './kit';

export async function askMic() {
  const ok = await audio.requestMic();
  saveProfile({ mic: ok });
  if (ok) await audio.open(true);
  else toast('Micro refusé. Tu peux jouer et écouter sans parler.');
}

const noSelect = Platform.OS === 'web' ? ({ userSelect: 'none', touchAction: 'none' } as object) : null;

function useTalk() {
  const { profile, speaker, talking, view } = useApp();
  useEffect(() => () => stopTalking(), []);
  const other = speaker && speaker.id !== view?.you ? speaker.name : null;
  const handlers = profile.mic
    ? { onPressIn: () => { startTalking(); }, onPressOut: () => stopTalking() }
    : { onPress: () => { askMic(); } };
  return { mic: profile.mic, talking, other, handlers };
}

export function TalkBar({ color = C.runner }: { color?: string }) {
  const { mic, talking, other, handlers } = useTalk();
  const label = talking ? 'Tu parles… relâche pour finir' : other ? `${other} parle` : mic ? 'Maintiens pour parler' : 'Activer le micro pour parler';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} {...handlers} delayLongPress={60000}
      style={[{ minHeight: 54, borderRadius: 16, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: talking ? color : other ? alpha(color, 0.18) : C.card2, borderWidth: 1, borderColor: talking || other ? color : C.line }, noSelect]}>
      <Icon name={mic || other ? 'mic' : 'micOff'} color={talking ? C.ink : other ? color : C.text} />
      <T bold color={talking ? C.ink : other ? color : C.text} style={{ flex: 1 }}>{label}</T>
      {talking || other ? <Row gap={3}>{[10, 18, 13, 20, 9].map((h, i) => <View key={i} style={{ width: 3, height: h, borderRadius: 2, backgroundColor: talking ? C.ink : color }} />)}</Row> : null}
    </Pressable>
  );
}

export function TalkButton({ color }: { color: string }) {
  const { mic, talking, other, handlers } = useTalk();
  return (
    <View style={{ alignItems: 'center' }}>
      {other ? (
        <View style={{ position: 'absolute', bottom: 76, right: 0, backgroundColor: color, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, width: 130 }}>
          <T size={12} bold color={C.ink} center lines={1}>{other} parle</T>
        </View>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel={mic ? 'Maintiens pour parler' : 'Activer le micro'} {...handlers} delayLongPress={60000}
        style={[{ width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: talking ? color : C.glass, borderWidth: 3, borderColor: color, transform: [{ scale: talking ? 1.12 : 1 }] }, noSelect]}>
        <Icon name={mic ? 'mic' : 'micOff'} size={28} color={talking ? C.ink : color} />
      </Pressable>
    </View>
  );
}
