import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Team } from '@shared/content';
import { tap } from '../lib/alerts';
import { serverNow, useApp } from '../lib/store';
import { Icon } from './Icon';
import { KeyboardScrollView, useKeyboardInput, useKeyboardInset } from './keyboard';

export const C = {
  bg: '#0B1020',
  card: '#141B30',
  card2: '#1C2540',
  line: '#28324F',
  text: '#F2F4FA',
  dim: '#9AA5C4',
  faint: '#66718F',
  runner: '#C8F560',
  hunter: '#FF6B4A',
  danger: '#FF4D6D',
  warn: '#FFC247',
  info: '#6CB8FF',
  ink: '#0B1020',
  glass: 'rgba(11,16,32,0.96)',
};
export const teamColor = (t: Team | null | undefined) => (t === 'hunter' ? C.hunter : t === 'runner' ? C.runner : C.dim);
export const alpha = (hex: string, a: number) => hex + Math.round(a * 255).toString(16).padStart(2, '0');

export function fmt(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export const fmtDist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(m % 1000 === 0 ? 0 : 1).replace('.', ',')} km` : `${Math.round(m)} m`);

export function useNow(ms = 500) {
  const [, f] = useState(0);
  useEffect(() => { const i = setInterval(() => f((x) => x + 1), ms); return () => clearInterval(i); }, [ms]);
  return serverNow();
}

export function T({ children, style, dim, size = 15, bold, color, center, lines }: { children: ReactNode; style?: StyleProp<TextStyle>; dim?: boolean; size?: number; bold?: boolean | 'heavy'; color?: string; center?: boolean; lines?: number }) {
  return (
    <Text numberOfLines={lines} style={[{ color: color ?? (dim ? C.dim : C.text), fontSize: size, lineHeight: Math.round(size * 1.35), fontWeight: bold === 'heavy' ? '900' : bold ? '700' : '400' }, center && { textAlign: 'center' }, style]}>
      {children}
    </Text>
  );
}
export const H1 = ({ children, color }: { children: ReactNode; color?: string }) => <T size={30} bold="heavy" color={color} style={{ letterSpacing: -0.5, lineHeight: 36 }}>{children}</T>;
export const Label = ({ children, color }: { children: ReactNode; color?: string }) => <T size={12} bold color={color ?? C.dim} style={{ letterSpacing: 1.2, textTransform: 'uppercase' }}>{children}</T>;

export function Row({ children, gap = 10, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Card({ children, style, accent }: { children: ReactNode; style?: StyleProp<ViewStyle>; accent?: string }) {
  return <View style={[s.card, accent ? { borderTopWidth: 0, borderLeftWidth: 3, borderLeftColor: accent, paddingLeft: 12, paddingVertical: 6 } : null, style]}>{children}</View>;
}

export function Button({ title, onPress, kind = 'primary', color = C.runner, icon, disabled, loading, small, style, testID }: {
  title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; color?: string; icon?: string; disabled?: boolean; loading?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const fg = kind === 'primary' ? C.ink : kind === 'danger' ? C.danger : kind === 'ghost' ? C.dim : C.text;
  const bg = kind === 'primary' ? color : 'transparent';
  return (
    <Pressable
      testID={testID} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: !!disabled }}
      disabled={disabled || loading} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, kind === 'secondary' && { borderWidth: 1, borderColor: C.faint }, kind === 'danger' && { borderWidth: 1, borderColor: C.danger }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} width={2.4} /> : null}
      <T bold center size={small ? 14 : 16} color={fg} style={{ flexShrink: 1 }}>{title}</T>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, color = C.text, bg = 'transparent', size = 42 }: { icon: string; onPress: () => void; label: string; color?: string; bg?: string; size?: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { tap(); onPress(); }} hitSlop={6}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: 4, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <Icon name={icon} size={size * 0.48} color={color} />
    </Pressable>
  );
}

/** À utiliser pour toute saisie, dans un Screen ou un Sheet : le champ actif reste au-dessus du clavier. */
export function Input(props: TextInputProps) {
  const kb = useKeyboardInput(props);
  return <TextInput placeholderTextColor={C.faint} selectionColor={C.runner} autoCorrect={false} {...props} {...kb} style={[s.input, props.style]} />;
}

export function Chip({ text, color = C.dim, icon }: { text: string; color?: string; icon?: string }) {
  return (
    <View style={s.chip}>
      {icon ? <Icon name={icon} size={13} color={color} width={2.5} /> : null}
      <T size={13} bold color={color}>{text}</T>
    </View>
  );
}

export function Toggle({ on, onChange, title, sub, color = C.runner }: { on: boolean; onChange: (v: boolean) => void; title: string; sub?: string; color?: string }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={title} accessibilityState={{ checked: on }} onPress={() => { tap(); onChange(!on); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T bold>{title}</T>
        {sub ? <T dim size={13}>{sub}</T> : null}
      </View>
      <View style={{ width: 44, height: 26, borderRadius: 4, padding: 3, backgroundColor: on ? color : C.faint, alignItems: on ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 20, height: 20, borderRadius: 2, backgroundColor: on ? C.ink : C.text }} />
      </View>
    </Pressable>
  );
}

export function Stepper({ label, value, min, max, step, format, onChange }: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void }) {
  const b = (d: number, icon: string, l: string) => {
    const n = Math.max(min, Math.min(max, value + d));
    return <View style={{ opacity: n === value ? 0.35 : 1 }}><IconButton bg={C.card2} icon={icon} label={`${l} : ${label}`} onPress={() => n !== value && onChange(n)} /></View>;
  };
  return (
    <Row>
      <View style={{ flex: 1 }}><T bold>{label}</T><T dim size={12}>{format(min)} à {format(max)}</T></View>
      {b(-step, 'minus', 'Diminuer')}
      <T bold size={17} center style={{ minWidth: 72 }}>{format(value)}</T>
      {b(step, 'plus', 'Augmenter')}
    </Row>
  );
}

export function Screen({ title, onBack, right, children, footer, scroll = true }: { title?: string; onBack?: () => void; right?: ReactNode; children: ReactNode; footer?: ReactNode; scroll?: boolean }) {
  const ins = useSafeAreaInsets();
  const kb = useKeyboardInset();
  // Le clavier recouvre la marge de sécurité du bas.
  const bottom = kb.inset ? 0 : ins.bottom;
  return (
    <View onLayout={kb.onLayout} style={{ flex: 1, backgroundColor: C.bg, paddingTop: ins.top, paddingBottom: kb.inset }}>
      <View style={s.frame}>
        {title || onBack ? (
          <Row style={{ paddingHorizontal: onBack ? 8 : 20, paddingRight: 12, paddingVertical: 6, minHeight: 54 }}>
            {onBack ? <IconButton icon="back" label="Retour" onPress={onBack} /> : null}
            <T size={20} bold="heavy" style={{ flex: 1 }} lines={1}>{title}</T>
            {right}
          </Row>
        ) : null}
        {scroll ? (
          <KeyboardScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingTop: title ? 4 : 16, gap: 16, paddingBottom: footer ? 16 : bottom + 24 }}>{children}</KeyboardScrollView>
        ) : <View style={{ flex: 1 }}>{children}</View>}
        {footer ? <View style={[s.footer, { paddingBottom: Math.max(bottom, 14) }]}>{footer}</View> : null}
      </View>
    </View>
  );
}

export function Sheet({ children, onClose, title }: { children: ReactNode; onClose?: () => void; title?: string }) {
  const ins = useSafeAreaInsets();
  const kb = useKeyboardInset();
  // Un clavier resté ouvert sur l'écran du dessous n'a plus lieu d'être.
  useEffect(() => { if (Keyboard.isVisible()) Keyboard.dismiss(); }, []);
  return (
    <View onLayout={kb.onLayout} style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', zIndex: 50, paddingBottom: kb.inset }]}>
      <Pressable accessibilityLabel="Fermer" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,8,16,0.65)' }]} onPress={onClose} />
      <View style={[s.sheet, kb.inset ? { paddingBottom: 16, maxHeight: Math.max(0, kb.available - ins.top - 12) } : { paddingBottom: Math.max(ins.bottom, 16) }]}>
        <Row style={{ marginBottom: 12 }}>
          <T size={19} bold="heavy" style={{ flex: 1 }}>{title}</T>
          {onClose ? <IconButton icon="close" label="Fermer le panneau" onPress={onClose} size={36} /> : null}
        </Row>
        <KeyboardScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: 12 }} bounces={false}>{children}</KeyboardScrollView>
      </View>
    </View>
  );
}

export function Confirm({ title, text, action, onConfirm, onClose, danger = true }: { title: string; text: string; action: string; onConfirm: () => void; onClose: () => void; danger?: boolean }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <T dim>{text}</T>
      <Button title={action} color={danger ? C.danger : C.runner} onPress={() => { onClose(); onConfirm(); }} />
      <Button title="Annuler" kind="ghost" onPress={onClose} />
    </Sheet>
  );
}

const toastColor: Record<string, string> = { approach: C.hunter, outOfZone: C.danger, shrink: C.warn, shrinkSoon: C.warn, captured: C.hunter, shield: C.info, scan: C.info, heat: C.warn, trap: C.warn, power: '#B79CFF', huntStart: C.runner, converted: C.hunter };

export function Toasts({ top = 8 }: { top?: number }) {
  const { toasts: all, view } = useApp();
  const ins = useSafeAreaInsets();
  const busy = view?.game && (view.game.contact || view.game.me.convertAt);
  const toasts = busy ? all.filter((t) => t.error) : all;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: ins.top + top, left: 0, right: 0, zIndex: 100, alignItems: 'center', gap: 6, paddingHorizontal: 16 }}>
      {toasts.map((t) => (
        <View key={t.id} accessibilityRole="alert" style={[s.toast, { borderLeftColor: t.error ? C.danger : toastColor[t.kind] ?? C.runner }]}>
          <T bold size={14}>{t.text}</T>
        </View>
      ))}
    </View>
  );
}

export function Empty({ icon, text }: { icon: string; text: string }) {
  return <View style={{ alignItems: 'center', gap: 12, paddingVertical: 48 }}><Icon name={icon} size={40} color={C.faint} /><T dim center>{text}</T></View>;
}

const s = StyleSheet.create({
  frame: { flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center' },
  card: { paddingTop: 14, gap: 10, borderTopWidth: 1, borderTopColor: C.line },
  btn: { minHeight: 48, borderRadius: 4, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnSmall: { minHeight: 40, paddingHorizontal: 12 },
  input: { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.faint, borderRadius: 4, color: C.text, fontSize: 18, paddingHorizontal: 14, minHeight: 50 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 2 },
  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 8, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.bg },
  sheet: { width: '100%', maxWidth: 520, alignSelf: 'center', maxHeight: '85%', backgroundColor: C.bg, borderTopLeftRadius: 6, borderTopRightRadius: 6, padding: 20, borderTopWidth: 1, borderColor: C.faint },
  toast: { maxWidth: 460, width: '100%', backgroundColor: C.card2, borderRadius: 3, borderLeftWidth: 4, paddingVertical: 10, paddingHorizontal: 12, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 6 },
});
