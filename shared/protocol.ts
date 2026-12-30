import type { GameConfig } from './config';
import type { AgentId, Team } from './content';
import type { Circle, LatLng } from './geo';

export interface Settings {
  durationMin: number;
  scanEveryMin: number;
  zoneDiameter: number;
}

export type Phase = 'lobby' | 'selection' | 'playing' | 'ended';
export type Heat = 'none' | 'cold' | 'warm' | 'hot';
export type EndReason = 'allCaptured' | 'timeout' | 'stopped' | 'runnersLeft' | 'huntersLeft';

export type ClientMsg =
  | { t: 'hello'; token: string; name: string }
  | { t: 'rename'; name: string }
  | { t: 'create' }
  | { t: 'join'; code: string }
  | { t: 'leave' }
  | { t: 'kick'; id: string }
  | { t: 'volunteer'; on: boolean }
  | { t: 'ready'; on: boolean }
  | { t: 'settings'; settings: Partial<Settings> }
  | { t: 'zone'; center: LatLng }
  | { t: 'formTeams' }
  | { t: 'backToLobby' }
  | { t: 'agent'; agent: AgentId }
  | { t: 'safety'; on: boolean }
  | { t: 'start' }
  | { t: 'pos'; lat: number; lng: number }
  | { t: 'capture' }
  | { t: 'power'; slot: 'small' | 'ultimate' }
  | { t: 'answer'; mission: string; choice: number }
  | { t: 'report'; mission: string }
  | { t: 'stop' }
  | { t: 'rematch' }
  | { t: 'talk'; on: boolean }
  | { t: 'history' }
  | { t: 'replay'; id: string }
  | { t: 'erase' }
  | { t: 'ping' }
  | { t: 'dev'; action: 'speed' | 'bot'; value?: number };

export type AlertKind =
  | 'huntStart' | 'scan' | 'shrinkSoon' | 'shrink' | 'approach' | 'heat' | 'contact' | 'contactEnd'
  | 'shield' | 'captured' | 'converted' | 'outOfZone' | 'power' | 'trap' | 'end' | 'info';

export interface GameEvent {
  kind: AlertKind;
  text: string;
}

export type ServerMsg =
  | { t: 'welcome'; config: GameConfig; dev: boolean }
  | { t: 'state'; view: RoomView }
  | { t: 'left'; reason?: string }
  | { t: 'error'; message: string; code?: string }
  | { t: 'event'; event: GameEvent }
  | { t: 'answer'; mission: string; correct: boolean; reward?: 'recharged' | 'reserve' | 'none' }
  | { t: 'speaker'; slot: number | null; id: string | null; name: string | null }
  | { t: 'history'; entries: HistoryEntry[] }
  | { t: 'replay'; replay: Replay }
  | { t: 'erased' }
  | { t: 'pong' };

export interface PlayerView {
  id: string;
  name: string;
  host: boolean;
  connected: boolean;
  ready: boolean;
  volunteer: boolean;
  team: Team | null;
  initialTeam: Team | null;
  agent: AgentId | null;
  safety: boolean;
  left: boolean;
  converting: boolean;
  captures: number;
  solved: number;
  capturedAt: number | null;
}

export interface MarkerView extends LatLng {
  id: string;
  name: string;
  team: Team;
  self: boolean;
  /** Adversaire révélé (hors zone ou pouvoir). */
  enemy: boolean;
  connected: boolean;
  converting: boolean;
}

export interface SectorView extends Circle {
  id: string;
  at: number;
  kind: 'scan' | 'sonar';
}

export interface MissionView extends LatLng {
  id: string;
  place: string;
  solved: boolean;
  inRange: boolean;
  retryAt: number;
  riddle: { kind: string; prompt: string; choices: string[] } | null;
}

export interface EffectView {
  label: string;
  until: number | null;
  good: boolean;
}

export interface ContactView {
  startedAt: number;
  endsAt: number;
  others: string[];
  /** Cap approximatif (0-7) vers l'adversaire le plus proche. */
  dir: number;
}

export interface GameView {
  startedAt: number;
  huntAt: number;
  endsAt: number;
  hunting: boolean;
  zone: Circle;
  nextZone: (Circle & { at: number }) | null;
  nextShrinkAt: number | null;
  shrinksDone: number;
  nextScanAt: number | null;
  runnersLeft: number;
  me: {
    team: Team;
    agent: AgentId;
    pos: LatLng | null;
    outOfZone: boolean;
    convertAt: number | null;
    shieldUntil: number;
    smallReadyAt: number;
    reserve: number;
    ultimateUsed: boolean;
    canAct: boolean;
  };
  markers: MarkerView[];
  sectors: SectorView[];
  heat: Heat | null;
  alert: { dir: number } | null;
  alertRadius: number | null;
  contactRadius: number;
  contact: ContactView | null;
  missions: MissionView[];
  traps: (LatLng & { id: string; kind: 'trap' | 'decoy'; until: number })[];
  effects: EffectView[];
}

export interface RoomView {
  code: string;
  phase: Phase;
  now: number;
  speed: number;
  you: string;
  isHost: boolean;
  settings: Settings;
  center: LatLng | null;
  players: PlayerView[];
  huntersNeeded: number;
  blockers: string[];
  game: GameView | null;
  result: { id: string; winner: Team | null; reason: EndReason; durationSec: number } | null;
}

export interface HistoryEntry {
  id: string;
  endedAt: number;
  durationSec: number;
  winner: Team | null;
  reason: EndReason;
  players: number;
  team: Team;
  initialTeam: Team;
  agent: AgentId;
  won: boolean;
  captures: number;
}

export interface ReplayPlayer {
  id: string;
  name: string;
  agent: AgentId;
  initialTeam: Team;
  /** Secondes depuis le départ. */
  capturedAt: number | null;
  leftAt: number | null;
  captures: number;
  /** [secondes, lat, lng] */
  track: [number, number, number][];
}

export interface Replay {
  id: string;
  endedAt: number;
  durationSec: number;
  winner: Team | null;
  reason: EndReason;
  you: string | null;
  zones: (Circle & { at: number })[];
  players: ReplayPlayer[];
  events: { at: number; text: string }[];
}

/** Trame vocale : [type][emplacement sur 2 octets][échantillons µ-law]. */
export const VOICE_FRAME = 1;
