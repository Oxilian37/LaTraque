import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Dimensions, Keyboard, Platform, ScrollView, type HostInstance, type KeyboardEvent, type KeyboardMetrics, type LayoutChangeEvent, type ScrollViewInstance, type ScrollViewProps, type TextInputInstance, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keyboardInset, keyboardTopOf, revealOffset, type Rest } from './keyboardLayout';

/** En dessous, un écart de hauteur dans le navigateur vient de ses barres d'outils. */
const WEB_MIN = 80;
/** Laisse au code natif Android le temps de réduire la fenêtre avant d'intervenir en secours. */
const ANDROID_GRACE = 400;
/** Passages successifs : sur Android, un défilement demandé trop tôt est ignoré. */
const PASSES = [60, 250, 500, 900, 1400];
const ANIMATION = 350;

const ANDROID = Platform.OS === 'android';
const WEB = Platform.OS === 'web';

type State = { top: number | null; settled: boolean };
const CLOSED: State = { top: null, settled: true };
let state = CLOSED;
let rest: (Rest & { width: number }) | null = null;
let grace: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
let stop: (() => void) | null = null;

function publish(next: State, e?: KeyboardEvent) {
  if (next.top === state.top && next.settled === state.settled) return;
  if (e && Platform.OS === 'ios') Keyboard.scheduleLayoutAnimation(e);
  state = next;
  listeners.forEach((l) => l());
}

/** Retient la hauteur de la fenêtre clavier fermé. La réduction native peut précéder l'événement clavier. */
function remember(width: number, bottom: number, nav: number) {
  if (!ANDROID || bottom <= 0 || state.top !== null) return;
  if (!rest || rest.width !== width || bottom >= rest.bottom) rest = { width, bottom, nav };
}

function setNative(m: KeyboardMetrics | null | undefined, e?: KeyboardEvent) {
  const top = keyboardTopOf(m, ANDROID, rest);
  if (top === null) {
    if (grace) { clearTimeout(grace); grace = null; }
    publish(CLOSED, e);
  } else if (!ANDROID || (state.top !== null && state.settled)) {
    publish({ top, settled: true }, e);
  } else {
    publish({ top, settled: false });
    grace ??= setTimeout(() => { grace = null; if (state.top !== null) publish({ top: state.top, settled: true }); }, ANDROID_GRACE);
  }
}

function watchNative() {
  const show = (e: KeyboardEvent) => setNative(e.endCoordinates, e);
  const hide = (e: KeyboardEvent) => setNative(null, e);
  Keyboard.addListener('keyboardDidShow', show);
  Keyboard.addListener('keyboardDidHide', hide);
  if (Platform.OS === 'ios') { Keyboard.addListener('keyboardWillShow', show); Keyboard.addListener('keyboardWillHide', hide); }
}

/** Rattrape un état du clavier qui aurait échappé aux écouteurs. */
function syncNative() {
  if (!ANDROID) return;
  const m = Keyboard.metrics();
  if (!!m !== (state.top !== null)) setNative(m);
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
    const open = vv.scale <= 1.01 && covered >= WEB_MIN && (typing || state.top !== null);
    publish(open ? { top, settled: true } : CLOSED);
  };
  update();
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update); };
}

// Écoute permanente : l'état survit aux changements d'écran.
if (!WEB) watchNative();

function subscribe(l: () => void) {
  listeners.add(l);
  if (WEB && !stop) stop = watchWeb();
  return () => {
    listeners.delete(l);
    if (WEB && !listeners.size && stop) { stop(); stop = null; state = CLOSED; }
  };
}
const useKeyboard = () => useSyncExternalStore(subscribe, () => state, () => CLOSED);

/**
 * Hauteur masquée par le clavier au bas d'un conteneur plein écran.
 * Si le système réduit lui-même la fenêtre, comme le fait le code natif Android, le résultat reste nul.
 */
export function useKeyboardInset() {
  const kb = useKeyboard();
  const nav = useSafeAreaInsets().bottom;
  const navRef = useRef(nav);
  navRef.current = nav;
  const [frame, setFrame] = useState({ width: 0, bottom: 0 });
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { y, width, height } = e.nativeEvent.layout;
    syncNative();
    remember(width, y + height, navRef.current);
    setFrame((f) => (f.width === width && f.bottom === y + height ? f : { width, bottom: y + height }));
  }, []);
  useEffect(() => remember(frame.width, frame.bottom, nav), [nav, frame]);
  const edge = frame.bottom || (ANDROID ? 0 : Dimensions.get('window').height);
  const inset = kb.settled ? keyboardInset(kb.top, edge, ANDROID, rest) : 0;
  return { inset, available: edge - inset, onLayout };
}

type Focus = { add: (n: TextInputInstance) => () => void; focus: (n: TextInputInstance) => void; blur: (n: TextInputInstance) => void; typed: (n: TextInputInstance) => void };
const FocusContext = createContext<Focus | null>(null);

/** Relie un champ de saisie à la zone défilante qui le contient. */
export function useKeyboardInput({ onFocus, onBlur, onChangeText }: TextInputProps) {
  const ctx = useContext(FocusContext);
  const ref = useRef<TextInputInstance>(null);
  useEffect(() => (ref.current && ctx ? ctx.add(ref.current) : undefined), [ctx]);
  return {
    ref,
    onFocus: (e: Parameters<NonNullable<TextInputProps['onFocus']>>[0]) => { if (ref.current) ctx?.focus(ref.current); onFocus?.(e); },
    onBlur: (e: Parameters<NonNullable<TextInputProps['onBlur']>>[0]) => { if (ref.current) ctx?.blur(ref.current); onBlur?.(e); },
    onChangeText: (t: string) => { onChangeText?.(t); if (ref.current) ctx?.typed(ref.current); },
  };
}

type Box = { y: number; h: number };
const measure = (n: HostInstance) => new Promise<Box>((r) => {
  const t = setTimeout(() => r({ y: 0, h: 0 }), 300);
  n.measureInWindow((_x, y, _w, h) => { clearTimeout(t); r({ y, h }); });
});
const measureIn = (n: HostInstance, parent: HostInstance) => new Promise<Box>((r) => {
  const t = setTimeout(() => r({ y: 0, h: 0 }), 300);
  n.measureLayout(parent, (_x, y, _w, h) => { clearTimeout(t); r({ y, h }); }, () => { clearTimeout(t); r({ y: 0, h: 0 }); });
});

/** Zone défilante qui amène le champ actif dans la partie visible. */
export function KeyboardScrollView({ children, onLayout, onContentSizeChange, onScrollBeginDrag, ...props }: ScrollViewProps) {
  const ref = useRef<ScrollViewInstance>(null);
  const inputs = useRef(new Set<TextInputInstance>());
  const active = useRef<TextInputInstance | null>(null);
  const manual = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const sent = useRef({ y: -1, at: 0 });
  const kb = useKeyboard();

  const focused = useCallback(() => {
    if (active.current) return active.current;
    for (const n of inputs.current) if (n.isFocused?.()) return (active.current = n);
    return null;
  }, []);

  const reveal = useCallback(async (last: boolean) => {
    const sv = ref.current, input = focused(), inner = sv?.getInnerViewRef();
    if (!sv || !input || !inner || manual.current) return;
    const [view, content, field] = await Promise.all([measure(sv), measure(inner), measureIn(input, inner)]);
    if (active.current !== input || ref.current !== sv || manual.current || !view.h || !field.h) return;
    const offset = view.y - content.y;
    // Seule la partie au-dessus du clavier compte, même si le conteneur passe dessous.
    const cut = state.top !== null && state.settled ? state.top - view.y : view.h;
    const visible = cut >= field.h ? Math.min(view.h, cut) : view.h;
    const y = revealOffset(offset, visible, content.h, field.y, field.h);
    if (Math.abs(y - offset) < 1) return;
    const now = Date.now();
    if (!last && Math.abs(sent.current.y - y) < 1 && now - sent.current.at < ANIMATION) return;
    sent.current = { y, at: now };
    // Au dernier passage, un saut direct rattrape une animation perdue.
    sv.scrollTo({ y, animated: !last });
  }, [focused]);

  const clear = useCallback(() => { timers.current.forEach(clearTimeout); timers.current = []; }, []);
  const schedule = useCallback(() => {
    clear();
    if (manual.current || !focused()) return;
    timers.current = PASSES.map((ms, i) => setTimeout(() => {
      const last = i === PASSES.length - 1;
      if (last) timers.current = [];
      syncNative();
      reveal(last);
    }, ms));
  }, [clear, focused, reveal]);

  const ctx = useMemo<Focus>(() => ({
    add: (n) => {
      inputs.current.add(n);
      return () => { inputs.current.delete(n); if (active.current === n) { active.current = null; clear(); } };
    },
    focus: (n) => { active.current = n; manual.current = false; sent.current = { y: -1, at: 0 }; schedule(); },
    blur: (n) => { if (active.current === n) { active.current = null; clear(); } },
    typed: (n) => {
      if (manual.current) return;
      active.current = n;
      if (!timers.current.length) schedule();
    },
  }), [schedule, clear]);

  useEffect(() => {
    if (kb.top !== null) { manual.current = false; schedule(); }
  }, [kb, schedule]);
  useEffect(() => clear, [clear]);

  return (
    <FocusContext.Provider value={ctx}>
      <ScrollView ref={ref} keyboardShouldPersistTaps="handled" {...props}
        onLayout={(e) => { schedule(); onLayout?.(e); }}
        onContentSizeChange={(w, h) => { schedule(); onContentSizeChange?.(w, h); }}
        onScrollBeginDrag={(e) => { manual.current = true; clear(); onScrollBeginDrag?.(e); }}>
        {children}
      </ScrollView>
    </FocusContext.Provider>
  );
}
