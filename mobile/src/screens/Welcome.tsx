import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { AUDIENCE, NAMES, TUTORIAL, rulesSections, teamName } from '@shared/content';
import type { EndReason } from '@shared/protocol';
import { requestAlerts } from '../lib/alerts';
import { audio } from '../lib/audio';
import { SIM_ALLOWED, normalizeServer } from '../lib/env';
import { requestLocation } from '../lib/location';
import { eraseData, reconnect, refreshPermissions, saveProfile, send, setName, setServer, useApp } from '../lib/store';
import { Icon } from '../ui/Icon';
import { Button, C, Card, Chip, Confirm, Empty, H1, Input, Label, Row, Screen, Sheet, T, Toggle, alpha, teamColor } from '../ui/kit';

export function Logo({ size = 150 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs>
        <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={C.runner} stopOpacity="0.55" />
          <Stop offset="1" stopColor={C.runner} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx="60" cy="60" r="56" stroke={C.line} strokeWidth="2" fill="none" />
      <Circle cx="60" cy="60" r="40" stroke={C.hunter} strokeWidth="3" strokeDasharray="150 102" strokeLinecap="round" fill="none" transform="rotate(110 60 60)" />
      <Circle cx="68" cy="54" r="30" fill="url(#glow)" />
      <Circle cx="68" cy="54" r="9" fill={C.runner} />
      <Circle cx="31" cy="86" r="7" fill={C.hunter} />
    </Svg>
  );
}

export function NameScreen() {
  const { config } = useApp();
  const [name, set] = useState('');
  const ok = name.trim().length >= config.lobby.nameMin;
  const go = () => ok && setName(name.trim());
  return (
    <Screen footer={<Button title="C’est parti" onPress={go} disabled={!ok} />}>
      <View style={{ alignItems: 'center', gap: 10, paddingTop: 48, paddingBottom: 28 }}>
        <Logo size={170} />
        <T size={42} bold="heavy" style={{ letterSpacing: -1.5 }}>{NAMES.game}</T>
        <T dim center size={16}>La poursuite grandeur nature,{'\n'}entre amis et en plein air.</T>
      </View>
      <Label>Ton pseudo</Label>
      <Input value={name} onChangeText={set} placeholder="Comment on t’appelle ?" maxLength={config.lobby.nameMax} onSubmitEditing={go} returnKeyType="go" accessibilityLabel="Pseudo" />
      <T dim size={13}>Aucun compte à créer. Ton pseudo n’est visible que par les joueurs de tes parties. {AUDIENCE}</T>
    </Screen>
  );
}

export function PermissionsScreen({ onDone }: { onDone: () => void }) {
  const { hasLocation, profile } = useApp();
  const [needSettings, setNeed] = useState(false);
  const [busy, setBusy] = useState(false);
  const ok = hasLocation || profile.sim;
  const ask = async () => {
    setBusy(true);
    const r = await requestLocation();
    await requestAlerts();
    await refreshPermissions();
    setNeed(r !== 'ok');
    setBusy(false);
  };
  const item = (icon: string, title: string, tag: string, text: string, done: boolean, action: () => void) => (
    <Card accent={done ? C.runner : undefined}>
      <Row>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: alpha(C.runner, 0.12), alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} color={C.runner} /></View>
        <View style={{ flex: 1, gap: 4 }}><T bold size={16}>{title}</T><Row><Chip text={done ? 'Autorisé' : tag} color={done ? C.runner : C.dim} icon={done ? 'check' : undefined} /></Row></View>
      </Row>
      <T dim size={14}>{text}</T>
      {!done ? <Button title="Autoriser" kind="secondary" small onPress={action} testID={`perm-${icon}`} /> : null}
    </Card>
  );
  return (
    <Screen footer={<Button title="Continuer" disabled={!ok} loading={busy} onPress={() => { saveProfile({ onboarded: true }); onDone(); }} />}>
      <View style={{ height: 12 }} />
      <H1>Avant de sortir</H1>
      <T dim>Le jeu a besoin de ta position pour arbitrer la partie.</T>
      {item('pin', 'Position en arrière-plan', 'Obligatoire', `Choisis « Toujours autoriser » pour que les alertes fonctionnent écran verrouillé. Ta position n’est envoyée que pendant une partie.`, hasLocation, ask)}
      {needSettings && !hasLocation ? (
        <Card accent={C.warn}>
          <T size={14}>{Platform.OS === 'web' ? 'La position a été refusée. Autorise-la dans les réglages du navigateur.' : 'Ouvre les réglages et autorise la position « Toujours ».'}</T>
          {Platform.OS !== 'web' ? <Button title="Ouvrir les réglages" small kind="secondary" onPress={() => Linking.openSettings()} /> : null}
        </Card>
      ) : null}
      {item('mic', 'Micro', 'Facultatif', 'Pour parler à ton équipe au talkie. Rien n’est enregistré. Sans micro, tu joues et tu écoutes quand même.', profile.mic, async () => saveProfile({ mic: await audio.requestMic() }))}
      {SIM_ALLOWED ? <Card><Toggle title="Simulation GPS" sub="Réservé au développement : joue sans sortir." on={profile.sim} onChange={(sim) => saveProfile({ sim })} color={C.info} /></Card> : null}
    </Screen>
  );
}

export function TutorialScreen({ onDone }: { onDone: () => void }) {
  const [i, set] = useState(0);
  const step = TUTORIAL[i];
  const last = i === TUTORIAL.length - 1;
  const color = [C.runner, C.runner, C.hunter, C.danger, C.warn][i];
  return (
    <Screen title="Tutoriel" right={<Button title="Passer" kind="ghost" small onPress={onDone} />}
      footer={<Row>{i > 0 ? <Button title="Précédent" kind="secondary" onPress={() => set(i - 1)} /> : null}<Button style={{ flex: 1 }} title={last ? 'J’ai compris' : 'Suivant'} color={color} onPress={() => (last ? onDone() : set(i + 1))} /></Row>}>
      <View style={{ alignItems: 'center', gap: 20, paddingTop: 50 }}>
        <View style={{ width: 180, height: 180, borderRadius: 90, borderWidth: 2, borderColor: alpha(color, 0.3), alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 130, height: 130, borderRadius: 65, backgroundColor: alpha(color, 0.14), alignItems: 'center', justifyContent: 'center' }}><Icon name={step.icon} size={64} color={color} width={1.8} /></View>
        </View>
        <T size={26} bold="heavy" center>{step.title}</T>
        <T dim size={17} center style={{ maxWidth: 340 }}>{step.text}</T>
        <Row gap={8}>{TUTORIAL.map((_, k) => <View key={k} style={{ width: k === i ? 24 : 8, height: 8, borderRadius: 4, backgroundColor: k === i ? color : C.line }} />)}</Row>
      </View>
    </Screen>
  );
}

export function RulesScreen({ onBack }: { onBack: () => void }) {
  const { config } = useApp();
  return (
    <Screen title="Règles du jeu" onBack={onBack}>
      <Row><Chip text={AUDIENCE} color={C.info} icon="users" /></Row>
      {rulesSections(config).map((r, i) => (
        <Card key={r.title} style={{ gap: 6 }}>
          <Row><T bold="heavy" color={C.runner}>{String(i + 1).padStart(2, '0')}</T><T bold size={16}>{r.title}</T></Row>
          <T dim>{r.text}</T>
        </Card>
      ))}
    </Screen>
  );
}

export type Nav = 'home' | 'rules' | 'tutorial' | 'history' | 'permissions';

export function HomeScreen({ go }: { go: (n: Nav) => void }) {
  const { profile, status, config, hasLocation } = useApp();
  const [code, setCode] = useState('');
  const [sheet, setSheet] = useState<null | 'settings' | 'erase'>(null);
  const [name, setN] = useState(profile.name);
  const [server, setSrv] = useState(profile.server);
  const online = status === 'online';
  const canPlay = hasLocation || profile.sim;
  const guard = (f: () => void) => () => (canPlay ? f() : go('permissions'));
  const join = guard(() => code.length === config.lobby.codeLength && send({ t: 'join', code }));
  const tile = (icon: string, label: string, n: Nav) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => go(n)} style={({ pressed }) => ({ flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 18, paddingVertical: 16, alignItems: 'center', gap: 8, opacity: pressed ? 0.7 : 1 })}>
      <Icon name={icon} color={C.runner} /><T size={13} bold>{label}</T>
    </Pressable>
  );
  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Row style={{ paddingTop: 8 }}>
          <Logo size={48} />
          <View style={{ flex: 1 }}><T dim size={13}>Salut</T><T size={20} bold="heavy" lines={1}>{profile.name}</T></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Réglages" onPress={() => { setN(profile.name); setSrv(profile.server); setSheet('settings'); }} style={{ padding: 10, borderRadius: 22, backgroundColor: C.card2 }}><Icon name="sliders" /></Pressable>
        </Row>
        {!online ? (
          <Card accent={status === 'offline' ? C.danger : C.warn}>
            <Row><Icon name="warn" color={status === 'offline' ? C.danger : C.warn} size={18} /><T style={{ flex: 1 }} size={14}>{status === 'offline' ? 'Serveur injoignable. Nouvel essai en cours…' : 'Connexion au serveur…'}</T>
              {status === 'offline' ? <Button title="Réessayer" small kind="secondary" onPress={reconnect} /> : null}</Row>
          </Card>
        ) : null}
        {!canPlay ? <Card accent={C.warn}><T size={14}>La position en arrière-plan est nécessaire pour jouer.</T><Button title="Autoriser la position" small color={C.warn} onPress={() => go('permissions')} /></Card> : null}
        <Card style={{ padding: 20, gap: 16, backgroundColor: '#18213A' }}>
          <Row><Chip text={`Mode ${NAMES.mode}`} color={C.runner} icon="refresh" /></Row>
          <H1>Prêt pour{'\n'}la traque ?</H1>
          <T dim>Crée une partie et partage le code avec tes amis.</T>
          <Button title="Créer une partie" icon="plus" disabled={!online} onPress={guard(() => send({ t: 'create' }))} />
        </Card>
        <Card>
          <Label>Rejoindre une partie</Label>
          <Input value={code} onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="CODE" maxLength={config.lobby.codeLength} autoCapitalize="characters" accessibilityLabel="Code de la partie" onSubmitEditing={join}
            style={{ textAlign: 'center', fontSize: 26, fontWeight: '800', letterSpacing: 8 }} />
          <Button title="Rejoindre" kind="secondary" disabled={!online || code.length !== config.lobby.codeLength} onPress={join} />
        </Card>
        <Row>{tile('history', 'Historique', 'history')}{tile('book', 'Règles', 'rules')}{tile('help', 'Tutoriel', 'tutorial')}</Row>
        <Button title="Effacer mes données" icon="trash" kind="ghost" small onPress={() => setSheet('erase')} />
      </Screen>
      {sheet === 'settings' ? (
        <Sheet title="Réglages" onClose={() => setSheet(null)}>
          <Label>Pseudo</Label>
          <Input value={name} onChangeText={setN} maxLength={config.lobby.nameMax} accessibilityLabel="Pseudo" />
          <Toggle title="Micro" sub="Pour parler au talkie." on={profile.mic} onChange={async (v) => saveProfile({ mic: v && (await audio.requestMic()) })} />
          <Toggle title="Sons d’alerte" on={!profile.muted} onChange={(v) => saveProfile({ muted: !v })} />
          {SIM_ALLOWED ? <Toggle title="Simulation GPS" sub="Réservé au développement." on={profile.sim} onChange={(sim) => saveProfile({ sim })} color={C.info} /> : null}
          <Label>Adresse du serveur</Label>
          <Input value={server} onChangeText={setSrv} autoCapitalize="none" keyboardType="url" style={{ fontSize: 14 }} accessibilityLabel="Adresse du serveur" />
          <Button title="Enregistrer" disabled={name.trim().length < config.lobby.nameMin} onPress={() => {
            if (name.trim() !== profile.name) setName(name.trim());
            const u = normalizeServer(server);
            if (u !== profile.server) setServer(u);
            setSheet(null);
          }} />
        </Sheet>
      ) : null}
      {sheet === 'erase' ? <Confirm title="Effacer mes données ?" text="Ton pseudo, ton historique et tes trajets seront supprimés de ce téléphone et du serveur. C’est définitif." action="Tout effacer" onConfirm={eraseData} onClose={() => setSheet(null)} /> : null}
    </View>
  );
}

export const REASONS: Record<EndReason, string> = {
  allCaptured: `Toutes les ${NAMES.runners} ont été capturées.`,
  timeout: `Des ${NAMES.runners} ont tenu jusqu’à la fin du chrono.`,
  stopped: 'L’hôte a arrêté la partie.',
  runnersLeft: `Plus aucune ${NAMES.runner} en jeu après un abandon.`,
  huntersLeft: `Plus aucun ${NAMES.hunter} en jeu après un abandon.`,
};

export function HistoryScreen({ onBack, open }: { onBack: () => void; open: (id: string) => void }) {
  const { history, status, config } = useApp();
  useEffect(() => { if (status === 'online') send({ t: 'history' }); }, [status]);
  return (
    <Screen title="Historique" onBack={onBack}>
      <T dim size={13}>Tes parties des {config.history.retentionDays} derniers jours sur ce téléphone.</T>
      {status !== 'online' && !history ? <Empty icon="warn" text="Connecte-toi au serveur pour voir ton historique." /> : null}
      {history?.length === 0 ? <Empty icon="history" text="Aucune partie pour l’instant." /> : null}
      {history?.map((h) => (
        <Pressable key={h.id} accessibilityRole="button" accessibilityLabel="Revoir la partie" onPress={() => open(h.id)}>
          <Card>
            <Row>
              <View style={{ width: 6, alignSelf: 'stretch', borderRadius: 3, backgroundColor: teamColor(h.team) }} />
              <View style={{ flex: 1, gap: 3 }}>
                <T bold size={16} color={!h.winner ? C.dim : h.won ? C.runner : C.danger}>{!h.winner ? 'Partie arrêtée' : h.won ? 'Victoire' : 'Défaite'}</T>
                <T dim size={13}>{new Date(h.endedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à {new Date(h.endedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} · {Math.max(1, Math.round(h.durationSec / 60))} min · {h.players} joueurs</T>
                <T size={13} color={teamColor(h.team)}>{h.initialTeam !== h.team ? `${teamName(h.initialTeam)} devenue ${teamName(h.team)}` : teamName(h.team)}{h.captures ? ` · ${h.captures} capture${h.captures > 1 ? 's' : ''}` : ''}</T>
              </View>
              <Icon name="play" color={C.dim} size={18} />
            </Row>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
