import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NAMES, getAgents, teamName } from '@shared/content';
import { COMPASS_FROM, COMPASS_LABELS, distance, offset } from '@shared/geo';
import type { GameView, Heat, MissionView } from '@shared/protocol';
import { SIM_ALLOWED } from '../lib/env';
import { clearAnswer, enableLockTalk, saveProfile, send, simMove, useApp } from '../lib/store';
import { Dot, GameMap, type MapCircle, type MapMarker } from '../ui/GameMap';
import { Icon } from '../ui/Icon';
import { Button, C, Card, Chip, Confirm, IconButton, Label, Row, Sheet, T, Toggle, fmt, fmtDist, teamColor, useNow } from '../ui/kit';
import { TalkButton } from '../ui/Talk';

const HEAT: Record<Heat, { label: string; color: string; n: number }> = {
  none: { label: 'Aucune piste', color: C.dim, n: 0 },
  cold: { label: 'Froid', color: '#6CB8FF', n: 1 },
  warm: { label: 'Tiède', color: C.warn, n: 2 },
  hot: { label: 'Chaud', color: C.hunter, n: 3 },
};
const MISSION = '#7C4DFF';

function Arrow({ dir, color, size = 26 }: { dir: number; color: string; size?: number }) {
  return <View style={{ transform: [{ rotate: `${dir * 45}deg` }] }}><Icon name="arrow" size={size} color={color} width={3} /></View>;
}

function Pulse({ color, size }: { color: string; size: number }) {
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const l = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1400, easing: Easing.out(Easing.ease), useNativeDriver: Platform.OS !== 'web' }));
    l.start();
    return () => l.stop();
  }, [a]);
  return <Animated.View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: color, opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }), transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.5] }) }] }} />;
}

const Timer = ({ icon, label, value, color = C.text }: { icon: string; label: string; value: string; color?: string }) => (
  <View style={{ flex: 1, alignItems: 'center' }}>
    <Row gap={4}><Icon name={icon} size={13} color={color === C.text ? C.dim : color} /><T size={11} dim>{label}</T></Row>
    <T bold size={15} color={color} style={{ fontVariant: ['tabular-nums'] }}>{value}</T>
  </View>
);

export function GameScreen() {
  const { view, config, profile, simPos, dev, status } = useApp();
  const v = view!;
  const g = v.game!;
  const now = useNow();
  const ins = useSafeAreaInsets();
  const [panel, setPanel] = useState<null | 'menu' | 'missions' | 'small' | 'ultimate' | 'stop' | 'leave' | 'sim'>(null);
  const [mission, setMission] = useState<string | null>(null);
  const [peek, setPeek] = useState(false);
  const [walk, setWalk] = useState(false);
  const [topH, setTopH] = useState(150);
  const [botH, setBotH] = useState(180);
  const sim = SIM_ALLOWED && profile.sim;
  const team = g.me.team;
  const col = teamColor(team);
  const agent = getAgents(config).find((a) => a.id === g.me.agent)!;
  const pw = agent.powers[team];
  const pos = (sim && simPos) || g.me.pos;
  const shielded = g.me.shieldUntil > now;
  const cooldown = g.me.smallReadyAt - now;
  const contactKey = g.contact?.startedAt;
  useEffect(() => { setPeek(false); if (contactKey) { setPanel(null); setMission(null); } }, [contactKey]);

  const circles: MapCircle[] = [{ id: 'zone', ...g.zone, stroke: '#FFFFFF', width: 3, mask: true }];
  if (g.nextZone) circles.push({ id: 'next', ...g.nextZone, stroke: '#E08A00', width: 3, dash: true });
  for (const s of g.sectors) circles.push({ ...s, stroke: s.kind === 'sonar' ? '#7C4DFF' : '#D9480F', fill: s.kind === 'sonar' ? 'rgba(124,77,255,0.25)' : 'rgba(255,107,74,0.28)' });
  if (pos && g.alertRadius) circles.push({ id: 'alert', ...pos, radius: g.alertRadius, stroke: g.alert ? '#E03131' : 'rgba(11,16,32,0.45)', dash: true, width: 1.5 });
  if (pos && team === 'hunter' && g.hunting) circles.push({ id: 'cr', ...pos, radius: g.contactRadius, stroke: '#E03131', fill: 'rgba(255,107,74,0.15)', width: 1.5 });

  const markers: MapMarker[] = [];
  g.missions.forEach((m, i) => markers.push({
    id: m.id, lat: m.lat, lng: m.lng, z: 1, label: `${NAMES.mission} ${i + 1}`, onPress: () => { clearAnswer(); setMission(m.id); },
    node: <View style={{ width: 28, height: 28, borderRadius: 8, transform: [{ rotate: '45deg' }], backgroundColor: m.solved ? '#8A90A0' : MISSION, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ transform: [{ rotate: '-45deg' }] }}><Icon name={m.solved ? 'check' : 'help'} size={16} width={3} /></View>
    </View>,
  }));
  for (const t of g.traps) markers.push({ ...t, z: 2, node: <View style={{ backgroundColor: C.ink, borderRadius: 12, padding: 4, borderWidth: 2, borderColor: col }}><Icon name={t.kind === 'trap' ? 'silex' : 'mirage'} size={14} color={col} /></View> });
  for (const m of g.markers) markers.push({ id: m.id, lat: m.self && pos ? pos.lat : m.lat, lng: m.self && pos ? pos.lng : m.lng, z: m.self ? 5 : m.enemy ? 4 : 3, node: <Dot color={teamColor(m.team)} self={m.self} ring={m.enemy} label={m.self ? undefined : m.name} /> });
  if (pos && !g.markers.some((m) => m.self)) markers.push({ id: 'me', ...pos, z: 5, node: <Dot color={col} self /> });

  const nearby = g.missions.find((m) => m.riddle);
  const openMission = g.missions.find((m) => m.id === mission);
  const heat = g.heat ? HEAT[g.heat] : null;

  const powerBtn = (slot: 'small' | 'ultimate') => {
    const used = slot === 'ultimate' && g.me.ultimateUsed;
    const wait = slot === 'small' && cooldown > 0;
    const ready = g.me.canAct && !used && !wait;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={pw[slot].name} onPress={() => setPanel(slot)}
        style={({ pressed }) => [st.power, { borderColor: ready ? agent.color : C.line, opacity: pressed ? 0.7 : 1 }]}>
        <Row gap={6}>
          <Icon name={slot === 'small' ? 'bolt' : 'star'} size={16} color={ready ? agent.color : C.faint} />
          <T bold size={13} lines={1} style={{ flex: 1 }} color={ready ? C.text : C.dim}>{pw[slot].name}</T>
        </Row>
        <T size={12} bold color={ready ? agent.color : C.faint} style={{ fontVariant: ['tabular-nums'] }}>
          {used ? 'Utilisé' : wait ? fmt(cooldown) : !g.me.canAct ? 'En attente' : slot === 'small' && g.me.reserve ? `Prêt ×${1 + g.me.reserve}` : slot === 'small' ? 'Prêt' : 'Usage unique'}
        </T>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <GameMap fit={{ ...(v.center ?? g.zone), radius: v.settings.zoneDiameter / 2 }} follow={pos} circles={circles} markers={markers}
        controlsTop={topH + 8} attributionBottom={botH} offsetY={(topH - botH) / 2} fitScale={1.25}
        onPress={sim ? (p) => simMove(p, !walk) : undefined} />

      {/* Haut */}
      <View pointerEvents="box-none" onLayout={(e) => setTopH(e.nativeEvent.layout.height)} style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: ins.top + 8, paddingHorizontal: 12, gap: 8 }}>
        <View style={st.hud}>
          <Row>
            <View style={{ flex: 1, gap: 4 }}>
              <Row><Chip text={teamName(team)} color={col} icon={team === 'hunter' ? 'radar' : 'spark'} /></Row>
              <T size={12} dim>{g.runnersLeft} {teamName('runner', g.runnersLeft > 1)} en fuite</T>
            </View>
            <View style={{ alignItems: 'center' }}>
              <T size={11} bold color={g.hunting ? C.dim : C.runner} style={{ letterSpacing: 1 }}>{g.hunting ? 'TEMPS RESTANT' : 'AVANCE'}</T>
              <T size={30} bold="heavy" style={{ fontVariant: ['tabular-nums'], lineHeight: 34 }}>{fmt((g.hunting ? g.endsAt : g.huntAt) - now)}</T>
            </View>
            <Row gap={6} style={{ flex: 1, justifyContent: 'flex-end' }}>
              <IconButton icon="flag" label={NAMES.missions} size={38} onPress={() => setPanel('missions')} />
              <IconButton icon="menu" label="Menu" size={38} onPress={() => setPanel('menu')} />
            </Row>
          </Row>
          <Row style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }}>
            <Timer icon="radar" label={NAMES.scan} value={g.nextScanAt ? fmt(g.nextScanAt - now) : '—'} />
            <Timer icon="shrink" label={`Zone ${g.shrinksDone}/${config.zone.shrinkAt.length}`} value={g.nextShrinkAt ? fmt(g.nextShrinkAt - now) : 'Finale'} color={g.nextZone ? C.warn : C.text} />
            {g.hunting ? null : <Timer icon="clock" label="Fin" value={fmt(g.endsAt - now)} />}
            {team === 'hunter' && g.sectors.length ? <Timer icon="eye" label="Repéré il y a" value={fmt(now - g.sectors[0].at)} /> : null}
          </Row>
        </View>
        {status !== 'online' ? <Banner color={C.danger} icon="warn" text="Réseau perdu. Reconnexion…" /> : null}
        {!g.me.pos ? <Banner color={C.info} icon="pin" text="Recherche du signal GPS…" /> : null}
        {g.me.outOfZone ? <Banner color={C.danger} icon="eye" text="Hors zone : tout le monde te voit !" /> : null}
        {!g.hunting ? <Banner color={col} icon="clock" text={team === 'hunter' ? `Patiente ici. Les ${NAMES.runners} prennent de l’avance.` : `Fonce ! Éloigne-toi avant le départ des ${NAMES.hunters}.`} /> : null}
        {shielded ? <Banner color={C.info} icon="shield" text={`${NAMES.shield} : indétectable encore ${fmt(g.me.shieldUntil - now)}`} /> : null}
        {g.alert && !g.contact ? (
          <View style={[st.banner, { backgroundColor: '#C92A2A' }]}>
            <Arrow dir={g.alert.dir} color="#fff" />
            <T bold style={{ flex: 1 }}>{`Un ${NAMES.hunter} arrive ${COMPASS_FROM[g.alert.dir]}`}</T>
          </View>
        ) : null}
        {heat ? (
          <View style={[st.banner, { backgroundColor: C.glass, borderWidth: 1.5, borderColor: heat.color }]}>
            <Row gap={4} style={{ alignItems: 'flex-end' }}>{[1, 2, 3].map((i) => <View key={i} style={{ width: 8, height: 8 + i * 6, borderRadius: 3, backgroundColor: i <= heat.n ? heat.color : C.line }} />)}</Row>
            <T bold="heavy" size={18} color={heat.color} style={{ flex: 1 }}>{heat.label}</T>
            <T size={12} dim>{['Cherche dans les secteurs', 'Une piste lointaine', 'Tu te rapproches', 'Tout près de toi !'][heat.n]}</T>
          </View>
        ) : null}
        {g.effects.length ? <Row gap={6} style={{ flexWrap: 'wrap' }}>{g.effects.map((e) => (
          <View key={e.label} style={{ backgroundColor: C.glass, borderRadius: 99 }}><Chip text={e.until ? `${e.label} ${fmt(e.until - now)}` : e.label} color={e.good ? C.runner : C.danger} /></View>
        ))}</Row> : null}
        {g.contact && peek ? <Pressable onPress={() => setPeek(false)}><Banner color={C.danger} icon="bolt" text={`${NAMES.contact} en cours · ${fmt(g.contact.endsAt - now)} · Afficher`} /></Pressable> : null}
      </View>

      {sim ? <View style={{ position: 'absolute', left: 12, bottom: botH + 26 }}><IconButton icon="move" label="Simulation" bg={C.glass} color={C.info} onPress={() => setPanel('sim')} /></View> : null}

      {/* Bas */}
      <View pointerEvents="box-none" onLayout={(e) => setBotH(e.nativeEvent.layout.height)} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: 12, paddingBottom: Math.max(ins.bottom, 12), gap: 10 }}>
        {nearby && !g.contact ? <Button title={`Résoudre l’énigme · ${nearby.place}`} icon="help" color="#B9A3FF" small onPress={() => { clearAnswer(); setMission(nearby.id); }} /> : null}
        <Row gap={10}>
          {powerBtn('small')}
          {powerBtn('ultimate')}
          <TalkButton color={col} />
        </Row>
      </View>

      {g.contact && !peek ? <ContactOverlay g={g} now={now} onPeek={() => setPeek(true)} spark={g.me.agent === 'silex' && team === 'runner' && !g.me.ultimateUsed ? pw.ultimate.name : null} /> : null}

      {g.me.convertAt ? (
        <View style={[StyleSheet.absoluteFill, st.overlay, { backgroundColor: '#2A0F0B' }]}>
          <View style={{ width: 200, height: 200, alignItems: 'center', justifyContent: 'center' }}>
            <Pulse color={C.hunter} size={160} />
            <T size={64} bold="heavy" color={C.hunter} style={{ lineHeight: 76 }}>{Math.max(0, Math.ceil((g.me.convertAt - now) / 1000))}</T>
          </View>
          <T size={28} bold="heavy" center>Tu changes de camp</T>
          <T dim center size={16}>Dans un instant, tu rejoins les {NAMES.hunters}. {agent.name} reste avec toi.</T>
          <Card style={{ alignSelf: 'stretch' }}>
            <T bold color={agent.color}>{NAMES.small} · {agent.powers.hunter.small.name}</T><T dim size={14}>{agent.powers.hunter.small.text}</T>
            <T bold color={agent.color}>{NAMES.ultimate} · {agent.powers.hunter.ultimate.name}</T><T dim size={14}>{g.me.ultimateUsed ? 'Déjà utilisé dans cette partie.' : agent.powers.hunter.ultimate.text}</T>
          </Card>
        </View>
      ) : null}

      {panel === 'small' || panel === 'ultimate' ? (() => {
        const used = panel === 'ultimate' && g.me.ultimateUsed;
        const wait = panel === 'small' && cooldown > 0;
        return (
          <Sheet title={pw[panel].name} onClose={() => setPanel(null)}>
            <Row><Chip text={panel === 'small' ? `${NAMES.small} · recharge ${fmt(config.powers.smallCooldownSec * 1000)}` : `${NAMES.ultimate} · une fois par partie`} color={agent.color} /></Row>
            <T size={16}>{pw[panel].text}</T>
            <Button color={agent.color} icon={panel === 'small' ? 'bolt' : 'star'} disabled={!g.me.canAct || used || wait}
              title={used ? 'Déjà utilisé' : wait ? `Disponible dans ${fmt(cooldown)}` : !g.me.canAct ? 'Disponible pendant la traque' : 'Activer'}
              onPress={() => { send({ t: 'power', slot: panel }); setPanel(null); }} />
          </Sheet>
        );
      })() : null}

      {panel === 'missions' ? (
        <Sheet title={NAMES.missions} onClose={() => setPanel(null)}>
          <T dim size={14}>Approche-toi à {config.missions.radius} m et résous l’énigme pour recharger ton {NAMES.small.toLowerCase()}.</T>
          {[...g.missions].sort((a, b) => Number(a.solved) - Number(b.solved) || (pos ? distance(pos, a) - distance(pos, b) : 0)).map((m) => (
            <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={m.place} onPress={() => { clearAnswer(); setPanel(null); setMission(m.id); }}>
              <Row style={{ backgroundColor: C.card2, borderRadius: 14, padding: 14 }}>
                <Icon name={m.solved ? 'check' : 'help'} color={m.solved ? C.runner : '#B9A3FF'} />
                <T bold style={{ flex: 1 }} lines={1}>{m.place}</T>
                <T dim size={13}>{m.solved ? 'Résolue' : pos ? fmtDist(distance(pos, m)) : ''}</T>
              </Row>
            </Pressable>
          ))}
        </Sheet>
      ) : null}

      {openMission ? <MissionSheet m={openMission} g={g} now={now} sim={sim} onClose={() => { setMission(null); clearAnswer(); }} /> : null}

      {panel === 'menu' ? (
        <Sheet title="Menu" onClose={() => setPanel(null)}>
          <Toggle title="Sons d’alerte" on={!profile.muted} onChange={(x) => saveProfile({ muted: !x })} />
          {Platform.OS !== 'web' && profile.mic ? <Toggle title="Parler écran verrouillé" sub="Le bouton lecture de l’écran verrouillé ouvre le talkie. Le micro reste en veille." on={profile.lockTalk} onChange={enableLockTalk} /> : null}
          <Label>Joueurs</Label>
          {v.players.filter((p) => !p.left).map((p) => (
            <Row key={p.id}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: teamColor(p.team) }} /><T style={{ flex: 1 }}>{p.name}</T><T dim size={13}>{p.connected ? teamName(p.team!) : 'Hors ligne'}</T></Row>
          ))}
          {v.isHost ? <Button title="Arrêter la partie" kind="danger" onPress={() => setPanel('stop')} /> : null}
          <Button title="Quitter la partie" icon="exit" kind="ghost" onPress={() => setPanel('leave')} />
        </Sheet>
      ) : null}
      {panel === 'stop' ? <Confirm title="Arrêter la partie ?" text="La partie se termine pour tout le monde, sans vainqueur." action="Arrêter" onConfirm={() => send({ t: 'stop' })} onClose={() => setPanel(null)} /> : null}
      {panel === 'leave' ? <Confirm title="Quitter la partie ?" text="Tu sors définitivement de cette partie." action="Quitter" onConfirm={() => send({ t: 'leave' })} onClose={() => setPanel(null)} /> : null}

      {panel === 'sim' && sim ? (
        <Sheet title="Simulation GPS" onClose={() => setPanel(null)}>
          <T dim size={14}>Touche la carte pour te déplacer. Ce panneau n’existe qu’en développement.</T>
          <Toggle title="Marcher au lieu de se téléporter" on={walk} onChange={setWalk} color={C.info} />
          <Row style={{ flexWrap: 'wrap' }} gap={8}>
            {[['Nord', 0], ['Est', 90], ['Sud', 180], ['Ouest', 270]].map(([l, b]) => <Button key={l} small kind="secondary" title={`${l} 50 m`} onPress={() => pos && simMove(offset(pos, 50, b as number), true)} />)}
            <Button small kind="secondary" title="Centre" onPress={() => simMove(g.zone, true)} />
            <Button small kind="secondary" title="Hors zone" onPress={() => simMove(offset(g.zone, g.zone.radius + 60, 0), true)} />
          </Row>
          {dev ? <>
            <Label>Vitesse du temps</Label>
            <Row gap={8}>{[1, 5, 20, 60].map((x) => <Button key={x} small style={{ flex: 1 }} kind={v.speed === x ? 'primary' : 'secondary'} color={C.info} title={`×${x}`} onPress={() => send({ t: 'dev', action: 'speed', value: x })} />)}</Row>
          </> : null}
        </Sheet>
      ) : null}
    </View>
  );
}

function Banner({ color, icon, text }: { color: string; icon: string; text: string }) {
  return (
    <View style={[st.banner, { backgroundColor: C.glass, borderWidth: 1.5, borderColor: color }]}>
      <Icon name={icon} color={color} size={20} /><T bold size={14} color={color} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

function ContactOverlay({ g, now, onPeek, spark }: { g: GameView; now: number; onPeek: () => void; spark: string | null }) {
  const c = g.contact!;
  const runner = g.me.team === 'runner';
  const [sure, setSure] = useState(false);
  const ins = useSafeAreaInsets();
  return (
    <View style={[StyleSheet.absoluteFill, st.overlay, { backgroundColor: runner ? '#4A0A1B' : '#3D1708', paddingTop: ins.top + 20, paddingBottom: ins.bottom + 20 }]}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, width: '100%', maxWidth: 420 }}>
        <Label color="#FFB3C0">{runner ? `${c.others.join(', ')} ${c.others.length > 1 ? 'sont' : 'est'} tout près` : 'Cible à portée'}</Label>
        <T size={44} bold="heavy" center style={{ lineHeight: 50, letterSpacing: -1 }}>{NAMES.contact}</T>
        <View style={{ width: 210, height: 210, alignItems: 'center', justifyContent: 'center' }}>
          <Pulse color={C.danger} size={170} />
          <View style={{ width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(0,0,0,0.3)', borderWidth: 3, borderColor: C.danger, alignItems: 'center', justifyContent: 'center' }}>
            <T size={42} bold="heavy" style={{ fontVariant: ['tabular-nums'], lineHeight: 50 }}>{fmt(c.endsAt - now)}</T>
            <Row gap={4}><Arrow dir={c.dir} color="#FFB3C0" size={16} /><T size={13} color="#FFB3C0" bold>{COMPASS_LABELS[c.dir]}</T></Row>
          </View>
        </View>
        <T size={22} bold="heavy" center>{runner ? 'Ne cours plus !' : `Trouve ${c.others[0]} !`}</T>
        <T center color="#F3D5DB" size={15}>{runner ? 'Cache-toi ou marche. Si on te trouve, joue franc jeu et confirme ta capture. Tiens bon jusqu’au bout pour te mettre à l’abri.' : `Regarde autour de toi, à moins de ${Math.round(g.contactRadius)} m. Une fois trouvée, la ${NAMES.runner} confirme sa capture sur son téléphone.`}</T>
      </View>
      <View style={{ width: '100%', maxWidth: 420, gap: 10 }}>
        {runner ? (sure ? (
          <Row>
            <Button style={{ flex: 1 }} title="Non" kind="secondary" onPress={() => setSure(false)} />
            <Button style={{ flex: 2 }} title="Confirmer la capture" color={C.danger} onPress={() => send({ t: 'capture' })} />
          </Row>
        ) : <Button title="On m’a trouvé" icon="flag" color={C.danger} onPress={() => setSure(true)} />) : null}
        {spark ? <Button title={`Utiliser ${spark}`} icon="star" color={C.warn} onPress={() => send({ t: 'power', slot: 'ultimate' })} /> : null}
        <Button title="Voir la carte" kind={runner ? 'ghost' : 'secondary'} icon="pin" onPress={onPeek} />
      </View>
    </View>
  );
}

function MissionSheet({ m, g, now, sim, onClose }: { m: MissionView; g: GameView; now: number; sim: boolean; onClose: () => void }) {
  const { answer, config } = useApp();
  const [report, setReport] = useState(false);
  const a = answer?.mission === m.id ? answer : null;
  const wait = m.retryAt - now;
  if (report) return <Confirm title="Signaler ce lieu ?" text="Lieu inaccessible, privé ou dangereux : il sera remplacé et ne sera plus proposé." action="Signaler" onConfirm={() => { send({ t: 'report', mission: m.id }); onClose(); }} onClose={() => setReport(false)} />;
  return (
    <Sheet title={m.place} onClose={onClose}>
      {m.solved ? (
        <Card accent={C.runner} style={{ alignItems: 'center' }}>
          <Icon name="check" size={40} color={C.runner} width={3} />
          <T size={20} bold="heavy">Bien joué !</T>
          <T dim center>{a?.reward === 'recharged' ? `Ton ${NAMES.small.toLowerCase()} est rechargée.` : a?.reward === 'reserve' ? `Tu gagnes une charge de réserve pour ton ${NAMES.small.toLowerCase()}.` : a?.reward === 'none' ? `Ton ${NAMES.small.toLowerCase()} est déjà pleine.` : 'Énigme déjà résolue.'}</T>
        </Card>
      ) : m.riddle ? (
        <>
          <Row><Chip text={m.riddle.kind} color="#B9A3FF" /></Row>
          <T size={18} bold>{m.riddle.prompt}</T>
          {wait > 0 ? <T color={C.danger} bold>Raté ! Réessaie dans {Math.ceil(wait / 1000)} s.</T> : a && !a.correct ? <T color={C.warn} bold>À toi de réessayer.</T> : null}
          {m.riddle.choices.map((ch, i) => (
            <Pressable key={ch} accessibilityRole="button" accessibilityLabel={ch} disabled={wait > 0} onPress={() => send({ t: 'answer', mission: m.id, choice: i })}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, backgroundColor: pressed ? '#3A2F6B' : C.card2, borderWidth: 1, borderColor: C.line, opacity: wait > 0 ? 0.4 : 1 })}>
              <T bold color="#B9A3FF">{'ABCD'[i]}</T><T bold style={{ flex: 1 }}>{ch}</T>
            </Pressable>
          ))}
        </>
      ) : (
        <Card>
          <T size={16}>{!g.me.canAct ? 'Les énigmes s’ouvrent au début de la traque.' : `Encore ${fmtDist(g.me.pos ? distance(g.me.pos, m) : 0)} à parcourir. Approche-toi à moins de ${config.missions.radius} m.`}</T>
          <T dim size={14}>Récompense : ton {NAMES.small.toLowerCase()} rechargée.</T>
          {sim ? <Button title="M’y téléporter (simulation)" small kind="secondary" onPress={() => simMove(m, true)} /> : null}
        </Card>
      )}
      {m.solved ? <Button title="Reprendre la partie" onPress={onClose} /> : <Button title="Signaler un lieu inadapté" icon="warn" kind="ghost" small onPress={() => setReport(true)} />}
    </Sheet>
  );
}

const st = StyleSheet.create({
  hud: { backgroundColor: C.glass, borderRadius: 20, padding: 12, gap: 8 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  power: { flex: 1, height: 64, backgroundColor: C.glass, borderRadius: 18, borderWidth: 2, paddingHorizontal: 12, justifyContent: 'center', gap: 2 },
  overlay: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14, zIndex: 40 },
});
