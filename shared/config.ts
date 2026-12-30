/**
 * Configuration unique de La Traque.
 * Tous les chiffres du jeu sont ici. L'hôte ne règle que les trois paramètres de `host`.
 * Côté serveur, un fichier JSON (variable CONFIG_FILE) peut surcharger n'importe quelle valeur.
 * Durées en secondes, distances en mètres.
 */
export const defaultConfig = {
  host: {
    durationMin: { default: 30, min: 15, max: 60, step: 5 },
    scanEveryMin: { default: 4, min: 2, max: 6, step: 1 },
    /** Diamètre de la zone. */
    zoneDiameter: { default: 1000, min: 300, max: 2000, step: 100 },
  },
  lobby: {
    minPlayers: 2,
    playersPerHunter: 5,
    minHunters: 1,
    codeLength: 5,
    nameMin: 2,
    nameMax: 16,
    /** Délai avant de transmettre le rôle d'hôte si l'hôte a perdu le réseau. */
    hostGraceSec: 90,
    /** Un joueur déconnecté avant le lancement est retiré après ce délai. */
    lobbyDropSec: 120,
    /** Salon vide ou écran de fin abandonné : suppression après ce délai. */
    idleRoomSec: 1800,
  },
  game: {
    headStartSec: 120,
    /** L'avance des Fugitifs est comprise dans la durée choisie. */
    headStartIncluded: true,
    convertSec: 30,
    tickMs: 1000,
    trackEverySec: 5,
  },
  scan: {
    /** Rayon du secteur = part du rayon actuel de la zone, bornée. */
    radiusRatio: 0.2,
    radiusMin: 40,
    radiusMax: 120,
    /** Décalage maximal du centre du secteur, en part de son rayon. */
    offsetRatio: 0.7,
    firstScanAtHuntStart: true,
  },
  proximity: {
    hot: 80,
    warm: 140,
    cold: 220,
    alert: 150,
    /** Les distances ci-dessus valent pour ce rayon de zone initial et s'adaptent à la taille. */
    referenceRadius: 500,
    scaleMin: 0.6,
    scaleMax: 1.25,
    alertRepeatSec: 20,
  },
  contact: {
    radius: 40,
    /** Le Contact se termine au-delà de cette distance (marge contre les sauts GPS). */
    exitRadius: 55,
    /** Au-delà de cette durée sans capture, le Fugitif est protégé. */
    maxSec: 60,
    timeoutShieldSec: 45,
    escapeShieldSec: 30,
  },
  zone: {
    /** Moments des 3 rétrécissements, en part de la durée de traque. */
    shrinkAt: [0.35, 0.6, 0.8],
    /** Rayon après chaque palier, en part du rayon initial. */
    shrinkTo: [0.75, 0.55, 0.35],
    minRadius: 60,
    announceSec: 90,
    /** Décentrage maximal, en part de la marge disponible. */
    driftRatio: 0.6,
    outTolerance: 10,
  },
  missions: {
    count: 5,
    radius: 35,
    retrySec: 5,
    /** Charges de réserve gardées si le petit pouvoir est déjà prêt. */
    maxReserve: 1,
    minSpacingRatio: 0.5,
    edgeMarginRatio: 0.85,
    overpassTimeoutMs: 20000,
    reportBanDays: 180,
    maxReports: 2,
  },
  powers: {
    smallCooldownSec: 180,
    /** Le pouvoir fort reste consommé après un changement de camp. */
    keepUltimateUsed: true,
    brume: { veilSec: 60, veilFactor: 0.5, stealthSec: 45, fogSec: 90 },
    echo: { listenSec: 90, listenFactor: 2, revealHuntersSec: 30, sonarFactor: 0.6, revealRunnersSec: 20 },
    mirage: { decoySec: 90, lureSec: 30, invertSec: 90 },
    silex: { trapRadius: 30, trapLifeSec: 300, wireRevealSec: 30, sparkShieldSec: 60, emberRevealSec: 20, blazeSec: 90, blazeFactor: 1.5 },
  },
  voice: {
    sampleRate: 12000,
    frameSamples: 1200,
    maxTalkSec: 30,
    idleReleaseMs: 1500,
    maxFrameBytes: 6000,
  },
  history: {
    retentionDays: 30,
    maxEntries: 50,
  },
  client: {
    gpsEveryMs: 2000,
    gpsMinDistance: 3,
    reconnectMaxMs: 10000,
    simSpeed: 8,
    simOrigin: { lat: 48.8462, lng: 2.3372 },
  },
};

export type GameConfig = typeof defaultConfig;

export function mergeConfig<T>(base: T, patch: unknown): T {
  if (patch === undefined || patch === null) return base;
  if (Array.isArray(base) || typeof base !== 'object') {
    if (Array.isArray(base) ? Array.isArray(patch) : typeof patch === typeof base) return patch as T;
    return base;
  }
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const k of Object.keys(out)) out[k] = mergeConfig(out[k], (patch as Record<string, unknown>)[k]);
  return out as T;
}

export function hunterCount(players: number, cfg: GameConfig = defaultConfig): number {
  return Math.max(cfg.lobby.minHunters, Math.round(players / cfg.lobby.playersPerHunter));
}
