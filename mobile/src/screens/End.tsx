import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { getAgents, teamName } from '@shared/content';
import type { LatLng } from '@shared/geo';
import type { Replay, ReplayPlayer } from '@shared/protocol';
import { clearReplay, send, useApp } from '../lib/store';
import { Dot, GameMap, type MapLine, type MapMarker } from '../ui/GameMap';
import { Icon } from '../ui/Icon';
import { Button, C, Card, Chip, IconButton, Label, Row, Screen, T, fmt, teamColor } from '../ui/kit';
import { TalkBar } from '../ui/Talk';
import { REASONS } from './Welcome';

export function EndScreen({ openReplay }: { openReplay: (id: string) => void }) {
  const { view, config } = useApp();
  const v = view!;
  const r = v.result!;
  const me = v.players.find((p) => p.id === v.you)!;
  const col = teamColor(r.winner);
  const agents = getAgents(config);
  return (
    <Screen footer={<Row>
      <Button title="Accueil" kind="secondary" onPress={() => send({ t: 'leave' })} />
      <Button style={{ flex: 1 }} title="Revanche" icon="refresh" onPress={() => send({ t: 'rematch' })} />
    </Row>}>
      <View style={{ alignItems: 'center', gap: 10, paddingVertical: 20 }}>
        <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: col + '26', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={r.winner === 'hunter' ? 'radar' : r.winner ? 'spark' : 'flag'} size={48} color={col} />
        </View>
        {r.winner ? <Row><Chip text={r.winner === me.team ? 'Victoire' : 'Défaite'} color={r.winner === me.team ? C.runner : C.danger} /></Row> : null}
        <T size={32} bold="heavy" center color={col} style={{ lineHeight: 38 }}>{r.winner ? `Les ${teamName(r.winner, true)} gagnent !` : 'Partie arrêtée'}</T>
        <T dim center>{REASONS[r.reason]}</T>
        <Row><Chip text={`Durée ${fmt(r.durationSec * 1000)}`} icon="clock" /></Row>
      </View>
      <Button title="Revoir les trajets" icon="play" color={C.info} onPress={() => openReplay(r.id)} />
      <TalkBar />
      <Card>
        <Label>Joueurs</Label>
        {v.players.map((p) => {
          const a = agents.find((x) => x.id === p.agent);
          return (
            <Row key={p.id} style={{ opacity: p.left ? 0.5 : 1 }}>
              <Icon name={p.agent ?? 'users'} color={teamColor(p.team)} />
              <View style={{ flex: 1 }}>
                <T bold>{p.name}{p.id === v.you ? ' (toi)' : ''}</T>
                <T dim size={12}>{a?.name} · {p.left ? 'a quitté' : p.initialTeam !== p.team ? `${teamName(p.initialTeam!)} → ${teamName(p.team!)}` : teamName(p.team!)}</T>
              </View>
              {p.captures ? <Chip text={`${p.captures} capt.`} color={C.hunter} /> : null}
              {p.solved ? <Chip text={`${p.solved}`} icon="help" color="#B9A3FF" /> : null}
            </Row>
          );
        })}
      </Card>
    </Screen>
  );
}

function posAt(p: ReplayPlayer, t: number): { pos: LatLng; i: number } | null {
  const tr = p.track;
  if (!tr.length || t < tr[0][0] - 5) return null;
  let i = 0;
  while (i < tr.length - 1 && tr[i + 1][0] <= t) i++;
  const a = tr[i], b = tr[i + 1];
  if (!b || t <= a[0]) return { pos: { lat: a[1], lng: a[2] }, i };
  const f = (t - a[0]) / Math.max(0.001, b[0] - a[0]);
  return { pos: { lat: a[1] + (b[1] - a[1]) * f, lng: a[2] + (b[2] - a[2]) * f }, i };
}

export function ReplayScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const { replay, status } = useApp();
  useEffect(() => { if (status === 'online') send({ t: 'replay', id }); }, [id, status]);
  useEffect(() => () => clearReplay(), []);
  if (!replay || replay.id !== id) return <Screen title="Rejeu" onBack={onBack}><ActivityIndicator color={C.runner} style={{ marginTop: 60 }} /></Screen>;
  return <Player r={replay} onBack={onBack} />;
}

function Player({ r, onBack }: { r: Replay; onBack: () => void }) {
  const total = Math.max(1, r.durationSec);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(() => [5, 10, 30, 60, 120].find((s) => total / s <= 45) ?? 120);
  const [tab, setTab] = useState<'players' | 'events'>('players');
  const bar = useRef(1);
  useEffect(() => {
    if (!playing) return;
    const i = setInterval(() => setT((x) => { const n = x + speed / 10; if (n >= total) { setPlaying(false); return total; } return n; }), 100);
    return () => clearInterval(i);
  }, [playing, speed, total]);

  const zone = [...r.zones].reverse().find((z) => z.at <= t) ?? r.zones[0];
  const lines: MapLine[] = [];
  const markers: MapMarker[] = [];
  const teamAt = (p: ReplayPlayer, s: number) => (p.capturedAt !== null && s >= p.capturedAt ? 'hunter' : p.initialTeam);
  for (const p of r.players) {
    if (p.leftAt !== null && t > p.leftAt) continue;
    const cur = posAt(p, t);
    if (!cur) continue;
    const pts = p.track.slice(0, cur.i + 1);
    const stride = Math.max(1, Math.floor(pts.length / 150));
    const thin = pts.filter((_, i) => i % stride === 0 || i === pts.length - 1);
    const before = thin.filter((q) => p.capturedAt === null || q[0] <= p.capturedAt).map((q) => ({ lat: q[1], lng: q[2] }));
    const after = p.capturedAt !== null && t >= p.capturedAt ? thin.filter((q) => q[0] >= p.capturedAt!).map((q) => ({ lat: q[1], lng: q[2] })) : null;
    const stroke = (tm: string) => (tm === 'hunter' ? '#E8590C' : '#4C9A00');
    if (after) { after.unshift(...before.slice(-1)); after.push(cur.pos); lines.push({ id: p.id + 'b', points: after, color: stroke('hunter') }); }
    else before.push(cur.pos);
    lines.push({ id: p.id, points: before, color: stroke(p.initialTeam) });
    markers.push({ id: p.id, ...cur.pos, z: p.id === r.you ? 2 : 1, node: <Dot color={teamColor(teamAt(p, t))} label={p.id === r.you || r.players.length <= 6 ? p.name : undefined} self={p.id === r.you} /> });
  }
  const lastEvent = useMemo(() => [...r.events].reverse().find((e) => e.at <= t), [r, Math.floor(t)]);

  return (
    <Screen title="Rejeu" onBack={onBack} scroll={false} right={<Chip text={r.winner ? teamName(r.winner, true) : 'Arrêtée'} color={teamColor(r.winner)} />}>
      <View style={{ flex: 1 }}>
        <GameMap fit={r.zones[0]} circles={[{ id: 'z', ...zone, stroke: '#fff', width: 3, mask: true }]} lines={lines} markers={markers} />
        {lastEvent ? <View pointerEvents="none" style={{ position: 'absolute', top: 12, left: 12, right: 64, backgroundColor: C.glass, borderRadius: 12, padding: 10 }}><T size={13} bold>{fmt(lastEvent.at * 1000)} · {lastEvent.text}</T></View> : null}
      </View>
      <View style={{ padding: 14, gap: 12 }}>
        <Pressable accessibilityLabel="Avancer dans le rejeu" onLayout={(e) => (bar.current = e.nativeEvent.layout.width)} onPress={(e) => {
            const ne = e.nativeEvent as { locationX?: number; offsetX?: number };
            const x = ne.locationX ?? ne.offsetX;
            if (typeof x === 'number' && Number.isFinite(x)) setT(Math.max(0, Math.min(1, x / bar.current)) * total);
          }} style={{ height: 24, justifyContent: 'center' }}>
          <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: C.line }}><View style={{ width: `${(t / total) * 100}%`, height: 6, borderRadius: 3, backgroundColor: C.runner }} /></View>
        </Pressable>
        <Row>
          <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Lecture'} bg={C.runner} color={C.ink} onPress={() => { if (t >= total) setT(0); setPlaying(!playing); }} />
          <T bold style={{ flex: 1, fontVariant: ['tabular-nums'] }}>{fmt(t * 1000)} / {fmt(total * 1000)}</T>
          <Button small kind="secondary" title={`×${speed}`} onPress={() => { const s = [5, 10, 30, 60, 120]; setSpeed(s[(s.indexOf(speed) + 1) % s.length]); }} />
          <Button small kind="secondary" title={tab === 'players' ? 'Événements' : 'Joueurs'} onPress={() => setTab(tab === 'players' ? 'events' : 'players')} />
        </Row>
        <ScrollView style={{ maxHeight: 130 }} contentContainerStyle={{ gap: 6 }}>
          {tab === 'players' ? r.players.map((p) => (
            <Row key={p.id}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: teamColor(teamAt(p, t)) }} /><T size={14} style={{ flex: 1 }}>{p.name}{p.id === r.you ? ' (toi)' : ''}</T>
              <T dim size={12}>{p.leftAt !== null ? `Départ à ${fmt(p.leftAt * 1000)}` : p.capturedAt !== null ? `Capture à ${fmt(p.capturedAt * 1000)}` : teamName(p.initialTeam)}</T></Row>
          )) : r.events.map((e, i) => (
            <Pressable key={i} onPress={() => setT(e.at)}><Row><T size={13} color={C.runner} style={{ width: 44 }}>{fmt(e.at * 1000)}</T><T size={13} style={{ flex: 1 }}>{e.text}</T></Row></Pressable>
          ))}
        </ScrollView>
      </View>
    </Screen>
  );
}
