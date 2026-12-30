import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Image, PanResponder, Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle as SvgCircle, Path, Polyline } from 'react-native-svg';
import type { Circle, LatLng } from '@shared/geo';
import { TILE_ATTRIBUTION, TILE_URL } from '../lib/env';
import { C, IconButton } from './kit';

export interface MapCircle extends Circle { id: string; stroke: string; fill?: string; dash?: boolean; width?: number; mask?: boolean }
export interface MapLine { id: string; points: LatLng[]; color: string; width?: number }
export interface MapMarker extends LatLng { id: string; node: ReactNode; onPress?: () => void; label?: string; z?: number }

const TILE = 256;
const world = (p: LatLng) => {
  const s = Math.sin((p.lat * Math.PI) / 180);
  return { x: (p.lng + 180) / 360, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) };
};
const unworld = (x: number, y: number): LatLng => ({ lng: x * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI });
const clampZ = (z: number) => Math.max(3, Math.min(19, z));
const mPerPx = (lat: number, z: number) => (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (TILE * 2 ** z);
export const zoomFor = (c: Circle, px: number) => clampZ(Math.log2((40075016.686 * Math.cos((c.lat * Math.PI) / 180) * px) / (TILE * c.radius * 2.3)));

const Tile = memo(function Tile({ z, x, y, size, ox, oy }: { z: number; x: number; y: number; size: number; ox: number; oy: number }) {
  const n = 2 ** z;
  const uri = TILE_URL.replace('{z}', String(z)).replace('{x}', String(((x % n) + n) % n)).replace('{y}', String(y));
  return (
    <Image
      source={Platform.OS === 'web' ? { uri } : { uri, headers: { 'User-Agent': 'LaTraque/1.0 (application de jeu privee)' } }}
      fadeDuration={0}
      style={{ position: 'absolute', left: (x - ox) * size, top: (y - oy) * size, width: size + 0.5, height: size + 0.5 }}
    />
  );
});

export interface GameMapProps {
  fit: Circle;
  follow?: LatLng | null;
  circles?: MapCircle[];
  lines?: MapLine[];
  markers?: MapMarker[];
  onPress?: (p: LatLng) => void;
  onCenter?: (p: LatLng) => void;
  controlsTop?: number;
  attributionBottom?: number;
  fitScale?: number;
  offsetY?: number;
}

export function GameMap({ fit, follow, circles = [], lines = [], markers = [], onPress, onCenter, controlsTop = 12, attributionBottom = 4, fitScale = 1, offsetY = 0 }: GameMapProps) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cam, setCam] = useState<{ x: number; y: number; z: number } | null>(null);
  const [locked, setLocked] = useState(true);
  const ref = useRef<any>(null);

  const fitKey = `${fit.lat.toFixed(5)},${fit.lng.toFixed(5)},${Math.round(fit.radius)}`;
  useEffect(() => {
    if (!size.w) return;
    setCam((c) => (c && onCenter ? c : { ...world(follow ?? fit), z: zoomFor(fit, Math.min(size.w, size.h) * fitScale) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, size.w > 0]);

  useEffect(() => {
    if (follow && locked) setCam((c) => (c ? { ...c, ...world(follow) } : c));
  }, [follow?.lat, follow?.lng, locked]);

  const live = useRef({ cam, size, onPress, onCenter, offsetY });
  live.current = { cam, size, onPress, onCenter, offsetY };

  const zoomBy = (d: number) => setCam((c) => (c ? { ...c, z: clampZ(c.z + d) } : c));

  const g = useRef({ start: { x: 0, y: 0, z: 0 }, moved: false, pinch: 0, pz: 0, ox: 0, oy: 0, t: 0 });
  const spread = (e: GestureResponderEvent) => {
    const [a, b] = e.nativeEvent.touches;
    return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
  };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, s) => Math.abs(s.dx) + Math.abs(s.dy) > 6,
    onPanResponderGrant: (e) => {
      const c = live.current.cam;
      if (c) g.current = { start: c, moved: false, pinch: 0, pz: c.z, ox: 0, oy: 0, t: Date.now() };
      if (e.nativeEvent.touches.length >= 2 && c) g.current.pinch = spread(e);
    },
    onPanResponderMove: (e, s) => {
      const st = g.current;
      if (!live.current.cam) return;
      if (e.nativeEvent.touches.length >= 2) {
        const d = spread(e);
        if (!st.pinch) { st.pinch = d; st.pz = live.current.cam.z; }
        st.moved = true;
        setCam((c) => (c ? { ...c, z: clampZ(st.pz + Math.log2(d / st.pinch)) } : c));
        return;
      }
      if (st.pinch) { st.pinch = 0; st.start = live.current.cam; st.ox = s.dx; st.oy = s.dy; }
      if (!st.moved && Math.hypot(s.dx, s.dy) < 8) return;
      st.moved = true;
      setLocked(false);
      const scale = TILE * 2 ** st.start.z;
      setCam({ x: st.start.x - (s.dx - st.ox) / scale, y: Math.max(0, Math.min(1, st.start.y - (s.dy - st.oy) / scale)), z: st.start.z });
    },
    onPanResponderRelease: (e) => {
      const { cam: c, size: sz, onPress: press, onCenter: center, offsetY: oy } = live.current;
      if (!c) return;
      if (g.current.moved) { center?.(unworld(c.x, c.y)); return; }
      if (!press) return;
      const scale = TILE * 2 ** c.z;
      const { locationX, locationY } = e.nativeEvent;
      press(unworld(c.x + (locationX - sz.w / 2) / scale, c.y + (locationY - sz.h / 2 - oy) / scale));
    },
    onPanResponderTerminationRequest: () => false,
  }), []);

  useEffect(() => {
    if (Platform.OS !== 'web' || !ref.current) return;
    const el = ref.current as HTMLElement;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(e.deltaY > 0 ? -0.5 : 0.5); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  let content: ReactNode = null;
  if (cam && size.w) {
    const scale = TILE * 2 ** cam.z;
    const cx = size.w / 2, cy = size.h / 2 + offsetY;
    const proj = (p: LatLng) => { const w = world(p); return { x: (w.x - cam.x) * scale + cx, y: (w.y - cam.y) * scale + cy }; };
    const tz = Math.min(19, Math.round(cam.z));
    const ts = TILE * 2 ** (cam.z - tz);
    const left = cam.x * scale - cx, top = cam.y * scale - cy;
    const tiles: ReactNode[] = [];
    const n = 2 ** tz;
    // Origine locale pour éviter les très grandes coordonnées.
    const ox = Math.floor((cam.x * n) / 8) * 8, oy = Math.floor((cam.y * n) / 8) * 8;
    for (let x = Math.floor(left / ts); x <= Math.floor((left + size.w) / ts); x++)
      for (let y = Math.max(0, Math.floor(top / ts)); y <= Math.min(n - 1, Math.floor((top + size.h) / ts)); y++)
        tiles.push(<Tile key={`${tz}/${x}/${y}`} z={tz} x={x} y={y} size={ts} ox={ox} oy={oy} />);
    const mpp = mPerPx(unworld(cam.x, cam.y).lat, cam.z);
    content = (
      <>
        <View pointerEvents="none" style={{ position: 'absolute', left: ox * ts - left, top: oy * ts - top }}>{tiles}</View>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(11,16,32,0.18)' }]} />
        <Svg pointerEvents="none" width={size.w} height={size.h} style={StyleSheet.absoluteFill}>
          {circles.map((c) => {
            const p = proj(c);
            const r = Math.max(1, c.radius / mpp);
            return [
              c.mask ? <Path key={c.id + 'm'} fillRule="evenodd" fill="rgba(11,16,32,0.5)" d={`M-10 -10H${size.w + 10}V${size.h + 10}H-10Z M${p.x - r} ${p.y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`} /> : null,
              <SvgCircle key={c.id} cx={p.x} cy={p.y} r={r} stroke={c.stroke} strokeWidth={c.width ?? 2.5} fill={c.fill ?? 'none'} strokeDasharray={c.dash ? '8 6' : undefined} />,
            ];
          })}
          {lines.map((l) => l.points.length > 1 ? (
            <Polyline key={l.id} points={l.points.map((q) => { const p = proj(q); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' ')} stroke={l.color} strokeWidth={l.width ?? 3} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          ) : null)}
        </Svg>
        {[...markers].sort((a, b) => (a.z ?? 0) - (b.z ?? 0)).map((m) => {
          const p = proj(m);
          if (p.x < -60 || p.y < -60 || p.x > size.w + 60 || p.y > size.h + 60) return null;
          const box = { position: 'absolute' as const, left: p.x - 50, top: p.y - 50, width: 100, height: 100, alignItems: 'center' as const, justifyContent: 'center' as const };
          return m.onPress ? (
            <View key={m.id} pointerEvents="box-none" style={box}>
              <Pressable accessibilityRole="button" accessibilityLabel={m.label} onPress={m.onPress} hitSlop={8}>{m.node}</Pressable>
            </View>
          ) : <View key={m.id} pointerEvents="none" style={box}>{m.node}</View>;
        })}
      </>
    );
  }

  return (
    <View ref={ref} style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: '#C9CED6' }, Platform.OS === 'web' && ({ userSelect: 'none', touchAction: 'none' } as object)]}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <View testID="map" style={StyleSheet.absoluteFill} {...pan.panHandlers}>{content}</View>
      <View style={{ position: 'absolute', right: 12, top: controlsTop, gap: 8 }}>
        <IconButton icon="plus" label="Zoomer" bg={C.glass} onPress={() => zoomBy(1)} />
        <IconButton icon="minus" label="Dézoomer" bg={C.glass} onPress={() => zoomBy(-1)} />
        {!onCenter ? <IconButton icon="target" label="Recentrer" bg={C.glass} color={follow && locked ? C.runner : C.text}
          onPress={() => { setLocked(true); setCam((c) => (c ? { ...c, ...world(follow ?? fit), z: follow ? c.z : zoomFor(fit, Math.min(size.w, size.h) * fitScale) } : c)); }} /> : null}
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, bottom: attributionBottom, backgroundColor: 'rgba(255,255,255,0.75)', paddingHorizontal: 5, paddingVertical: 1, borderTopRightRadius: 6 }}>
        <Text style={{ fontSize: 10, color: '#333' }}>{TILE_ATTRIBUTION}</Text>
      </View>
    </View>
  );
}

export function Dot({ color, label, self, ring }: { color: string; label?: string; self?: boolean; ring?: boolean }) {
  const d = self ? 22 : 16;
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      {self ? <View style={{ position: 'absolute', width: 40, height: 40, borderRadius: 20, backgroundColor: color + '55' }} /> : null}
      <View style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: color, borderWidth: 3, borderColor: ring ? C.danger : C.ink }} />
      {label ? (
        <View style={{ position: 'absolute', top: d + 2, backgroundColor: C.glass, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 }}>
          <Text numberOfLines={1} style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{label}</Text>
        </View>
      ) : null}
    </View>
  );
}
