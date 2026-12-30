import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Keyboard, Platform, ScrollView, type HostInstance, type KeyboardEvent, type KeyboardMetrics, type LayoutChangeEvent, type ScrollViewInstance, type ScrollViewProps, type TextInputInstance, type TextInputProps } from 'react-native';

/** Espace gardé au-dessus du champ actif, pour voir son libellé. */
const ABOVE = 36;
/** Espace gardé sous le champ actif, pour atteindre le bouton qui le suit quand la place le permet. */
const BELOW = 76;
/** En dessous, un écart de hauteur dans le navigateur vient de ses barres d'outils. */
const WEB_MIN = 80;

// Position du haut du clavier dans la fenêtre, ou null quand il est fermé.
let keyboardTop: number | null = null;
const listeners = new Set<() => void>();
let stop: (() => void) | null = null;

function publish(top: number | null, e?: KeyboardEvent) {
  if (top === keyboardTop) return;
  if (e && Platform.OS === 'ios') Keyboard.scheduleLayoutAnimation(e);
  keyboardTop = top;
  listeners.forEach((l) => l());
}

// On se fie au haut du clavier : sur Android, sa hauteur annoncée exclut la barre de navigation.
const topOf = (m: KeyboardMetrics | null | undefined) => (m && m.height > 0 && m.screenY > 0 ? m.screenY : null);

function watchNative() {
  keyboardTop = topOf(Keyboard.metrics());
  const show = (e: KeyboardEvent) => publish(topOf(e.endCoordinates), e);
  const hide = (e: KeyboardEvent) => publish(null, e);
  const subs = [Keyboard.addListener('keyboardDidShow', show), Keyboard.addListener('keyboardDidHide', hide)];
  if (Platform.OS === 'ios') subs.push(Keyboard.addListener('keyboardWillShow', show), Keyboard.addListener('keyboardWillHide', hide));
  return () => subs.forEach((s) => s.remove());
}

function watchWeb() {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  if (!vv) return () => {};
  const update = () => {
    const top = vv.offsetTop + vv.height;
    const covered = window.innerHeight - top;
    const el = document.activeElement;
    const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable);
    // Après la perte du focus, on attend que le clavier se referme pour ne pas déplacer le bouton touché.
    const open = vv.scale <= 1.01 && covered >= WEB_MIN && (typing || keyboardTop !== null);
    publish(open ? top : null);
  };
  update();
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update); };
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (!stop) stop = Platform.OS === 'web' ? watchWeb() : watchNative();
  return () => {
    listeners.delete(l);
    if (!listeners.size && stop) { stop(); stop = null; keyboardTop = null; }
  };
}
const useKeyboardTop = () => useSyncExternalStore(subscribe, () => keyboardTop, () => null);

/**
 * Hauteur masquée par le clavier au bas d'un conteneur plein écran.
 * Si le système réduit lui-même la fenêtre, le résultat reste nul.
 */
export function useKeyboardInset() {
  const top = useKeyboardTop();
  const [frame, setFrame] = useState({ y: 0, height: 0 });
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    setFrame((f) => (f.y === y && f.height === height ? f : { y, height }));
  }, []);
  const inset = top === null ? 0 : Math.max(0, Math.round(frame.y + frame.height - top));
  return { inset, available: frame.height - inset, onLayout };
}

type Focus = { focus: (n: TextInputInstance) => void; blur: (n: TextInputInstance) => void };
const FocusContext = createContext<Focus | null>(null);

/** Relie un champ de saisie à la zone défilante qui le contient. */
export function useKeyboardInput({ onFocus, onBlur }: TextInputProps) {
  const ctx = useContext(FocusContext);
  const ref = useRef<TextInputInstance>(null);
  useEffect(() => {
    const n = ref.current;
    return () => { if (n) ctx?.blur(n); };
  }, [ctx]);
  return {
    ref,
    onFocus: (e: Parameters<NonNullable<TextInputProps['onFocus']>>[0]) => { if (ref.current) ctx?.focus(ref.current); onFocus?.(e); },
    onBlur: (e: Parameters<NonNullable<TextInputProps['onBlur']>>[0]) => { if (ref.current) ctx?.blur(ref.current); onBlur?.(e); },
  };
}

const measure = (n: HostInstance) => new Promise<{ y: number; h: number }>((r) => n.measureInWindow((_x, y, _w, h) => r({ y, h })));

/** Décalage de défilement qui garde le champ visible, avec ses marges si possible. */
function revealOffset(offset: number, view: number, content: number, top: number, height: number) {
  const room = Math.max(0, view - height);
  const above = Math.min(ABOVE, room / 2);
  const below = Math.min(BELOW, room - above);
  let y = offset;
  if (top + height + below > y + view) y = top + height + below - view;
  if (top - above < y) y = top - above;
  return Math.max(0, Math.min(y, content - view));
}

/** Zone défilante qui amène le champ actif dans la partie visible. */
export function KeyboardScrollView({ children, onLayout, onContentSizeChange, ...props }: ScrollViewProps) {
  const ref = useRef<ScrollViewInstance>(null);
  const active = useRef<TextInputInstance | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const kb = useKeyboardTop();

  const reveal = useCallback(async () => {
    const sv = ref.current, input = active.current, inner = sv?.getInnerViewRef();
    if (!sv || !input || !inner) return;
    const [view, content, field] = await Promise.all([measure(sv), measure(inner), measure(input)]);
    if (active.current !== input || ref.current !== sv || !view.h || !field.h) return;
    const offset = view.y - content.y;
    const y = revealOffset(offset, view.h, content.h, field.y - content.y, field.h);
    if (Math.abs(y - offset) >= 1) sv.scrollTo({ y, animated: true });
  }, []);

  const clear = useCallback(() => { timers.current.forEach(clearTimeout); timers.current = []; }, []);
  // Second passage : la mise en page native peut suivre d'un instant.
  const schedule = useCallback(() => {
    clear();
    if (active.current) timers.current = [setTimeout(reveal, 30), setTimeout(reveal, 350)];
  }, [clear, reveal]);

  const ctx = useMemo<Focus>(() => ({
    focus: (n) => { active.current = n; schedule(); },
    blur: (n) => { if (active.current === n) { active.current = null; clear(); } },
  }), [schedule, clear]);

  useEffect(() => { if (kb !== null) schedule(); }, [kb, schedule]);
  useEffect(() => clear, [clear]);

  return (
    <FocusContext.Provider value={ctx}>
      <ScrollView ref={ref} keyboardShouldPersistTaps="handled" {...props}
        onLayout={(e) => { schedule(); onLayout?.(e); }}
        onContentSizeChange={(w, h) => { schedule(); onContentSizeChange?.(w, h); }}>
        {children}
      </ScrollView>
    </FocusContext.Provider>
  );
}
