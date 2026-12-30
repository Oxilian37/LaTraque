import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, Share, Text, View } from 'react-native';
import { NAMES, SAFETY_RULES, getAgents, teamName, type Team } from '@shared/content';
import type { LatLng } from '@shared/geo';
import type { PlayerView, RoomView, Settings } from '@shared/protocol';
import { currentPosition } from '../lib/location';
import { send, toast, useApp } from '../lib/store';
import { GameMap } from '../ui/GameMap';
import { Icon } from '../ui/Icon';
import { Button, C, Card, Chip, Confirm, IconButton, Label, Row, Screen, Stepper, T, Toggle, alpha, fmtDist, teamColor } from '../ui/kit';
import { TalkBar } from '../ui/Talk';

async function shareCode(code: string) {
  const message = `Rejoins ma partie de ${NAMES.game} avec le code ${code}`;
  try {
    if (Platform.OS === 'web' && !navigator.share) { await navigator.clipboard.writeText(code); toast('Code copié.'); return; }
    await Share.share({ message });
  } catch { toast(`Code : ${code}`); }
}

function PlayerRow({ p, me, onKick, right }: { p: PlayerView; me: boolean; onKick?: () => void; right?: ReactNode }) {
  const { speaker } = useApp();
  const talking = speaker?.id === p.id;
  const col = p.team ? teamColor(p.team) : p.volunteer ? C.hunter : C.info;
  return (
    <Row style={{ opacity: p.connected ? 1 : 0.5, minHeight: 38 }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: alpha(col, 0.18), alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: talking ? col : 'transparent' }}>
        {talking ? <Icon name="mic" size={18} color={col} /> : p.agent ? <Icon name={p.agent} size={20} color={col} /> : <T bold color={col}>{p.name[0]?.toUpperCase()}</T>}
      </View>
      <View style={{ flex: 1 }}>
        <Row gap={6}><T bold lines={1} style={{ flexShrink: 1 }}>{p.name}{me ? ' (toi)' : ''}</T>{p.host ? <Icon name="crown" size={15} color={C.warn} /> : null}</Row>
        {!p.connected ? <T size={12} dim>Déconnecté</T> : !p.team && p.volunteer ? <T size={12} color={C.hunter}>Volontaire {NAMES.hunter}</T> : null}
      </View>
      {right}
      {onKick ? <IconButton icon="close" label={`Exclure ${p.name}`} size={30} color={C.dim} bg="transparent" onPress={onKick} /> : null}
    </Row>
  );
}

const Stat = ({ icon, value, label }: { icon: string; value: string; label: string }) => (
  <View style={{ flex: 1, alignItems: 'center' }}>
    <Row gap={5}><Icon name={icon} size={15} color={C.dim} /><T bold size={16}>{value}</T></Row><T dim size={11}>{label}</T>
  </View>
);

export function LobbyScreen() {
  const { view, dev } = useApp();
  const v = view!;
  const me = v.players.find((p) => p.id === v.you)!;
  const [edit, setEdit] = useState(false);
  const [kick, setKick] = useState<PlayerView | null>(null);
  const [quit, setQuit] = useState(false);
  const readyCount = v.players.filter((p) => p.ready).length;
  if (edit && v.isHost) return <SettingsScreen v={v} onDone={() => setEdit(false)} />;
  return (
    <View style={{ flex: 1 }}>
      <Screen title="Salon" right={<IconButton icon="exit" label="Quitter le salon" onPress={() => setQuit(true)} />}
        footer={<>
          {v.isHost && v.blockers.length ? <T dim size={13} center>{v.blockers[0]}</T> : null}
          <Row>
            <Button style={{ flex: 1 }} title={me.ready ? 'Prêt !' : 'Je suis prêt'} icon={me.ready ? 'check' : undefined} kind={me.ready ? 'secondary' : 'primary'} onPress={() => send({ t: 'ready', on: !me.ready })} />
            {v.isHost ? <Button style={{ flex: 1.2 }} title="Former les camps" color={C.warn} disabled={v.blockers.length > 0} onPress={() => send({ t: 'formTeams' })} /> : null}
          </Row>
        </>}>
        <Pressable accessibilityRole="button" accessibilityLabel="Partager le code" onPress={() => shareCode(v.code)}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12 }}>
            <View style={{ flex: 1 }}>
              <Label>Code de la partie</Label>
              <Text testID="room-code" style={{ fontSize: 38, fontWeight: '900', color: C.runner, letterSpacing: 8, lineHeight: 46 }}>{v.code}</Text>
            </View>
            <View style={{ alignItems: 'center', gap: 4 }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' }}><Icon name="share" size={20} /></View>
              <T dim size={11}>Partager</T>
            </View>
          </Card>
        </Pressable>
        <TalkBar />
        <Card style={{ padding: 14, gap: 10 }}>
          <Row><View style={{ flex: 1 }}><Label>Partie · mode {NAMES.mode}</Label></View>{v.isHost ? <Button title={v.center ? 'Modifier' : 'Préparer'} icon="sliders" small kind={v.center ? 'secondary' : 'primary'} color={C.warn} onPress={() => setEdit(true)} style={{ minHeight: 34 }} /> : null}</Row>
          <Row>
            <Stat icon="clock" value={`${v.settings.durationMin} min`} label="Durée" />
            <Stat icon="radar" value={`${v.settings.scanEveryMin} min`} label={NAMES.scan} />
            <Stat icon="target" value={fmtDist(v.settings.zoneDiameter)} label="Diamètre" />
          </Row>
          {!v.center ? <T size={13} color={C.warn} center>La zone de jeu n’est pas encore placée.</T> : null}
        </Card>
        <Card style={{ padding: 14 }}><Toggle title={`Volontaire pour être ${NAMES.hunter}`} sub={`${v.huntersNeeded} ${teamName('hunter', v.huntersNeeded > 1)} au départ, le sort complète.`} on={me.volunteer} onChange={(on) => send({ t: 'volunteer', on })} color={C.hunter} /></Card>
        <Card style={{ padding: 14, gap: 10 }}>
          <Row><View style={{ flex: 1 }}><Label>Joueurs ({v.players.length})</Label></View>
            {dev && v.isHost ? <Pressable accessibilityRole="button" accessibilityLabel="Ajouter 3 joueurs simulés" onPress={() => send({ t: 'dev', action: 'bot', value: 3 })}><Chip text="+3 bots" color={C.info} /></Pressable> : null}
            <T dim size={13}>{readyCount}/{v.players.length} prêts</T></Row>
          {v.players.map((p) => (
            <PlayerRow key={p.id} p={p} me={p.id === v.you} onKick={v.isHost && p.id !== v.you ? () => setKick(p) : undefined}
              right={<Chip text={p.ready ? 'Prêt' : 'En attente'} color={p.ready ? C.runner : C.faint} icon={p.ready ? 'check' : undefined} />} />
          ))}
        </Card>
      </Screen>
      {kick ? <Confirm title={`Exclure ${kick.name} ?`} text="Ce joueur ne pourra plus rejoindre ce salon." action="Exclure" onConfirm={() => send({ t: 'kick', id: kick.id })} onClose={() => setKick(null)} /> : null}
      {quit ? <Confirm title="Quitter le salon ?" text={v.isHost && v.players.length > 1 ? 'Un autre joueur deviendra l’hôte.' : 'Tu pourras revenir avec le code.'} action="Quitter" onConfirm={() => send({ t: 'leave' })} onClose={() => setQuit(false)} /> : null}
    </View>
  );
}

function SettingsScreen({ v, onDone }: { v: RoomView; onDone: () => void }) {
  const { config, profile } = useApp();
  const [st, setSt] = useState<Settings>(v.settings);
  const [center, setCenter] = useState<LatLng | null>(v.center);
  const [origin, setOrigin] = useState<{ p: LatLng; k: number } | null>(v.center ? { p: v.center, k: 0 } : null);
  const locate = async () => {
    const p = profile.sim ? config.client.simOrigin : await currentPosition();
    if (!p) toast('Position introuvable. Déplace la carte à la main.');
    const q = p ?? { lat: 46.6, lng: 2.4 };
    setCenter(q);
    setOrigin((o) => ({ p: q, k: (o?.k ?? 0) + 1 }));
  };
  useEffect(() => { if (!origin) locate(); }, []);
  const h = config.host;
  const up = (k: keyof Settings) => (n: number) => setSt({ ...st, [k]: n });
  return (
    <Screen title="Réglages de la partie" onBack={onDone} scroll={false}
      footer={<Button title="Valider la zone" icon="check" disabled={!center} onPress={() => { send({ t: 'settings', settings: st }); send({ t: 'zone', center: center! }); onDone(); }} />}>
      <View style={{ flex: 1, minHeight: 220 }}>
        {origin && center ? (
          <>
            <GameMap key={origin.k} fit={{ ...origin.p, radius: st.zoneDiameter / 2 }} fitScale={0.85} onCenter={setCenter}
              circles={[{ id: 'z', ...center, radius: st.zoneDiameter / 2, stroke: '#5E8C00', fill: 'rgba(200,245,96,0.18)', width: 3, mask: true }]} />
            <View pointerEvents="none" style={{ position: 'absolute', left: '50%', top: '50%', marginLeft: -6, marginTop: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: C.ink, borderWidth: 2, borderColor: '#fff' }} />
            <View pointerEvents="none" style={{ position: 'absolute', top: 12, left: 12, right: 64, backgroundColor: C.glass, borderRadius: 12, padding: 10 }}><T size={13} bold>Déplace la carte pour centrer la zone</T></View>
            <View style={{ position: 'absolute', right: 12, bottom: 12 }}><IconButton icon="target" label="Ma position" bg={C.glass} onPress={locate} /></View>
          </>
        ) : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><T dim>Recherche de ta position…</T></View>}
      </View>
      <View style={{ padding: 16, gap: 12 }}>
        <Stepper label="Diamètre de la zone" value={st.zoneDiameter} {...h.zoneDiameter} format={fmtDist} onChange={up('zoneDiameter')} />
        <Stepper label="Durée" value={st.durationMin} {...h.durationMin} format={(n) => `${n} min`} onChange={up('durationMin')} />
        <Stepper label={NAMES.scan} value={st.scanEveryMin} {...h.scanEveryMin} format={(n) => `${n} min`} onChange={up('scanEveryMin')} />
      </View>
    </Screen>
  );
}

export function SelectionScreen() {
  const { view, config } = useApp();
  const v = view!;
  const me = v.players.find((p) => p.id === v.you)!;
  const team = me.team!;
  const col = teamColor(team);
  const agents = getAgents(config);
  const [step, setStep] = useState<'agent' | 'safety' | 'wait'>(me.safety ? 'wait' : 'agent');
  const [quit, setQuit] = useState(false);
  const exit = <IconButton icon="exit" label="Quitter la partie" onPress={() => setQuit(true)} />;
  const confirm = quit ? <Confirm title="Quitter la partie ?" text="Les camps devront peut-être être reformés." action="Quitter" onConfirm={() => send({ t: 'leave' })} onClose={() => setQuit(false)} /> : null;

  if (step === 'agent') return (
    <View style={{ flex: 1 }}>
      <Screen title="Choisis ton agent" right={exit} footer={<Button title="Continuer" color={col} disabled={!me.agent} onPress={() => setStep(me.safety ? 'wait' : 'safety')} />}>
        <Card accent={col} style={{ alignItems: 'center', gap: 6 }}>
          <Icon name={team === 'hunter' ? 'radar' : 'spark'} size={34} color={col} />
          <Label color={col}>Tu es</Label>
          <T size={32} bold="heavy" color={col}>{teamName(team)}</T>
          <T dim center size={14}>{team === 'hunter' ? `Capture toutes les ${NAMES.runners} avant la fin du chrono.` : `Échappe aux ${NAMES.hunters} jusqu’à la fin du chrono.`}</T>
        </Card>
        {agents.map((a) => {
          const sel = me.agent === a.id;
          const pw = a.powers[team];
          return (
            <Pressable key={a.id} accessibilityRole="radio" accessibilityLabel={a.name} accessibilityState={{ selected: sel }} onPress={() => send({ t: 'agent', agent: a.id })}>
              <Card accent={sel ? a.color : undefined}>
                <Row gap={12}>
                  <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: alpha(a.color, 0.18), alignItems: 'center', justifyContent: 'center' }}><Icon name={a.id} size={28} color={a.color} /></View>
                  <View style={{ flex: 1 }}><T size={19} bold="heavy">{a.name}</T><T size={13} color={a.color} bold>{a.title}</T></View>
                  {sel ? <Icon name="check" color={a.color} width={3} /> : null}
                </Row>
                {sel ? <T dim size={13} style={{ fontStyle: 'italic' }}>« {a.motto} »</T> : null}
                <View style={{ gap: 2 }}><T size={13} bold color={a.color}>{NAMES.small} · {pw.small.name}</T><T size={13} dim>{pw.small.text}</T></View>
                <View style={{ gap: 2 }}><T size={13} bold color={a.color}>{NAMES.ultimate} · {pw.ultimate.name}</T><T size={13} dim>{pw.ultimate.text}</T></View>
              </Card>
            </Pressable>
          );
        })}
      </Screen>
      {confirm}
    </View>
  );

  if (step === 'safety') return (
    <Screen title="Sécurité" onBack={() => setStep('agent')} footer={<Button title="J’accepte ces consignes" icon="shield" color={C.warn} onPress={() => { send({ t: 'safety', on: true }); setStep('wait'); }} />}>
      <T dim>Le jeu se joue dehors, pour de vrai. Lis ces consignes avant de partir.</T>
      <Card>{SAFETY_RULES.map((r) => <Row key={r} style={{ alignItems: 'flex-start' }}><Icon name="check" color={C.warn} size={20} width={2.6} /><T style={{ flex: 1 }}>{r}</T></Row>)}</Card>
      <Card accent={C.info}><T size={14}>Fair-play : pendant un {NAMES.contact}, la {NAMES.runner} ne court pas et confirme elle-même sa capture si on la trouve.</T></Card>
    </Screen>
  );

  const group = (t: Team) => {
    const list = v.players.filter((p) => p.team === t);
    return (
      <Card>
        <Label color={teamColor(t)}>{teamName(t, true)} ({list.length})</Label>
        {list.map((p) => <PlayerRow key={p.id} p={p} me={p.id === v.you} right={<Chip text={p.safety && p.agent ? agents.find((a) => a.id === p.agent)!.name : 'Choisit…'} color={p.safety && p.agent ? teamColor(t) : C.faint} icon={p.safety && p.agent ? 'check' : undefined} />} />)}
      </Card>
    );
  };
  return (
    <View style={{ flex: 1 }}>
      <Screen title="Les camps" onBack={() => setStep('agent')} right={exit}
        footer={<>
          {v.blockers.length ? <T dim size={13} center>{v.blockers[0]}</T> : null}
          {v.isHost ? <Button title="Lancer la partie" icon="play" disabled={v.blockers.length > 0} onPress={() => send({ t: 'start' })} /> : <T center bold color={col} style={{ paddingVertical: 12 }}>En attente du lancement par l’hôte…</T>}
        </>}>
        <TalkBar />
        {group('hunter')}
        {group('runner')}
        {v.isHost ? <Button title="Revenir au salon" icon="refresh" kind="ghost" small onPress={() => send({ t: 'backToLobby' })} /> : null}
      </Screen>
      {confirm}
    </View>
  );
}
