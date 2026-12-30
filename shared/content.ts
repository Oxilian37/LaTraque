import { defaultConfig, type GameConfig } from './config';

export type Team = 'hunter' | 'runner';
export type AgentId = 'brume' | 'echo' | 'mirage' | 'silex';

/** Noms affichés dans le jeu. */
export const NAMES = {
  game: 'La Traque',
  mode: 'Bascule',
  hunter: 'Veilleur',
  hunters: 'Veilleurs',
  runner: 'Luciole',
  runners: 'Lucioles',
  contact: 'Face-à-face',
  scan: 'Balayage',
  mission: 'Balise',
  missions: 'Balises',
  small: 'Astuce',
  ultimate: "Coup d'éclat",
  shield: 'Abri',
};

export const teamName = (t: Team, plural = false) =>
  t === 'hunter' ? (plural ? NAMES.hunters : NAMES.hunter) : plural ? NAMES.runners : NAMES.runner;

export interface PowerInfo {
  name: string;
  text: string;
}
export interface AgentInfo {
  id: AgentId;
  name: string;
  title: string;
  color: string;
  motto: string;
  powers: Record<Team, { small: PowerInfo; ultimate: PowerInfo }>;
}

export const AGENT_IDS: AgentId[] = ['brume', 'echo', 'mirage', 'silex'];

export function getAgents(c: GameConfig = defaultConfig): AgentInfo[] {
  const { brume, echo, mirage, silex } = c.powers;
  const { hunters, runners, scan, contact } = NAMES;
  return [
    {
      id: 'brume',
      name: 'Brume',
      title: 'Discrétion',
      color: '#8FB8DE',
      motto: 'On ne poursuit pas ce qu’on ne voit pas.',
      powers: {
        runner: {
          small: { name: 'Voile', text: `Les ${hunters} ne te sentent que de plus près pendant ${brume.veilSec} s.` },
          ultimate: { name: 'Nappe', text: `Aucune ${NAMES.runner} n’apparaît au prochain ${scan.toLowerCase()}.` },
        },
        hunter: {
          small: { name: 'Pas feutré', text: `Tu ne déclenches plus d’alerte pendant ${brume.stealthSec} s.` },
          ultimate: { name: 'Brouillard', text: `Les alertes de toutes les ${runners} se taisent pendant ${brume.fogSec} s.` },
        },
      },
    },
    {
      id: 'echo',
      name: 'Écho',
      title: 'Écoute',
      color: '#B79CFF',
      motto: 'Chaque pas finit par me revenir.',
      powers: {
        runner: {
          small: { name: 'Ouïe fine', text: `Tu es alerté de ${echo.listenFactor} fois plus loin pendant ${echo.listenSec} s.` },
          ultimate: { name: 'Grand écho', text: `Ton équipe voit tous les ${hunters} en direct pendant ${echo.revealHuntersSec} s.` },
        },
        hunter: {
          small: { name: 'Sonar', text: `Révèle un secteur resserré autour de la ${NAMES.runner} la plus proche.` },
          ultimate: { name: 'Résonance', text: `Ton équipe voit toutes les ${runners} en direct pendant ${echo.revealRunnersSec} s.` },
        },
      },
    },
    {
      id: 'mirage',
      name: 'Mirage',
      title: 'Tromperie',
      color: '#F28FC4',
      motto: 'Crois ce que tu veux. Tu auras tort.',
      powers: {
        runner: {
          small: { name: 'Fausse lueur', text: `Laisse ici un leurre qui trompe les indices des ${hunters} pendant ${mirage.decoySec} s.` },
          ultimate: { name: 'Illusion', text: `Au prochain ${scan.toLowerCase()}, chaque ${NAMES.runner} apparaît dans un faux secteur.` },
        },
        hunter: {
          small: { name: 'Fausse piste', text: `La ${NAMES.runner} la plus proche reçoit une alerte venue du mauvais côté pendant ${mirage.lureSec} s.` },
          ultimate: { name: 'Hallucination', text: `Les alertes de toutes les ${runners} indiquent l’opposé pendant ${mirage.invertSec} s.` },
        },
      },
    },
    {
      id: 'silex',
      name: 'Silex',
      title: 'Pièges',
      color: '#F5B85B',
      motto: 'Une étincelle, et tout change.',
      powers: {
        runner: {
          small: { name: 'Fil tendu', text: `Pose un piège ici. Le ${NAMES.hunter} qui le franchit est révélé ${silex.wireRevealSec} s.` },
          ultimate: { name: 'Étincelle', text: `Rompt un ${contact} et te met à l’abri ${silex.sparkShieldSec} s.` },
        },
        hunter: {
          small: { name: 'Braises', text: `Pose un piège ici. La ${NAMES.runner} qui le franchit est révélée ${silex.emberRevealSec} s.` },
          ultimate: { name: 'Embrasement', text: `Brûle abris, leurres et pièges adverses et élargit ton ${contact} pendant ${silex.blazeSec} s.` },
        },
      },
    },
  ];
}

export const SAFETY_RULES = [
  'Je joue à pied, sur des lieux ouverts au public.',
  'Je regarde où je vais avant de regarder mon écran.',
  'Je traverse aux passages piétons et je reste loin des voies ferrées, des chantiers et des berges.',
  'Je ne touche personne : la capture se confirme sur le téléphone.',
  'Je respecte les passants et le calme du voisinage.',
  'À la nuit tombée, je porte quelque chose de visible.',
  'En cas de danger, j’arrête de jouer et j’appelle le 112.',
];

export const AUDIENCE = 'Jeu conseillé à partir de 15 ans.';

export function rulesSections(c: GameConfig = defaultConfig) {
  const n = NAMES;
  const min = (s: number) => (s % 60 === 0 ? `${s / 60} min` : `${s} s`);
  return [
    { title: 'Le but', text: `Mode ${n.mode}. Les ${n.hunters} traquent les ${n.runners} dans une zone circulaire. Chaque ${n.runner} capturée change de camp. Les ${n.hunters} gagnent s’ils attrapent tout le monde. Une seule ${n.runner} libre à la fin du chrono fait gagner les ${n.runners}.` },
    { title: 'Les camps', text: `Un ${n.hunter} pour ${c.lobby.playersPerHunter} joueurs environ, au moins ${c.lobby.minHunters}. Les volontaires passent en premier, le sort complète ou départage. Les camps sont formés avant le choix de l’agent.` },
    { title: 'Le départ', text: `Les ${n.runners} ont ${min(c.game.headStartSec)} d’avance. Les ${n.hunters} attendent sur place.` },
    { title: 'Le repérage', text: `Chaque ${n.scan.toLowerCase()} montre aux ${n.hunters} un secteur où se trouve chaque ${n.runner}. Entre deux, leurs indices passent de froid à tiède puis à chaud. Une ${n.runner} est alertée quand un ${n.hunter} approche, avec la direction d’où il vient. Tes coéquipiers restent visibles.` },
    { title: `Le ${n.contact}`, text: `À moins de ${c.contact.radius} m, le ${n.contact} commence. Fair-play : la ${n.runner} ne court plus. Si le ${n.hunter} la trouve, elle confirme elle-même sa capture. Le ${n.contact} cesse quand les joueurs s’éloignent, et la ${n.runner} est à l’abri ${min(c.contact.escapeShieldSec)}. Après ${min(c.contact.maxSec)} sans capture, elle est à l’abri ${min(c.contact.timeoutShieldSec)}.` },
    { title: 'La bascule', text: `Après une capture, tu patientes ${min(c.game.convertSec)} puis tu rejoins les ${n.hunters} avec le même agent et ses pouvoirs de ${n.hunter}. Tu gagnes avec eux.` },
    { title: 'La zone', text: `La zone rétrécit ${c.zone.shrinkAt.length} fois. Chaque palier est annoncé ${min(c.zone.announceSec)} avant. Hors zone, tout le monde te voit en direct.` },
    { title: `Les ${n.missions.toLowerCase()}`, text: `${c.missions.count} énigmes t’attendent sur des lieux réels. Approche-toi à ${c.missions.radius} m et trouve la réponse pour recharger ton ${n.small.toLowerCase()}. Tu peux réessayer. Signale un lieu inadapté pour qu’il ne revienne plus.` },
    { title: 'Les agents', text: `Quatre agents, ouverts aux deux camps. L’${n.small.toLowerCase()} se recharge en ${min(c.powers.smallCooldownSec)}. Le ${n.ultimate.toLowerCase()} ne sert qu’une fois par partie.` },
    { title: 'Le talkie', text: 'Maintiens le bouton pour parler à ton équipe. Rien n’est enregistré. Sans micro, tu peux quand même jouer et écouter.' },
    { title: 'Réseau et abandon', text: 'Si tu perds le réseau, ta dernière position reste en jeu. Si tu quittes, tu sors de la partie. Si l’hôte part, un autre joueur prend le relais.' },
    { title: 'Tes données', text: `Ta position n’est envoyée que pendant la partie. Les trajets restent visibles ${c.history.retentionDays} jours par les joueurs de la partie. Tu peux tout effacer depuis l’accueil.` },
  ];
}

export const TUTORIAL = [
  { icon: 'users', title: 'Rassemble tes amis', text: `Crée une partie et partage le code. Dès ${defaultConfig.lobby.minPlayers} joueurs, l’hôte forme les camps.` },
  { icon: 'spark', title: `Fuis comme une ${NAMES.runner}`, text: `Profite de ton avance. Quand une alerte vibre, regarde d’où vient le ${NAMES.hunter} et change de route.` },
  { icon: 'radar', title: `Traque comme un ${NAMES.hunter}`, text: `Fonce vers les secteurs du ${NAMES.scan.toLowerCase()}, puis laisse-toi guider : froid, tiède, chaud.` },
  { icon: 'bolt', title: `Joue franc jeu au ${NAMES.contact}`, text: `${NAMES.runner}, tu ne cours plus. Si on te trouve, confirme ta capture et rejoins les ${NAMES.hunters}.` },
  { icon: 'flag', title: 'Utilise tes atouts', text: `Résous les énigmes des ${NAMES.missions.toLowerCase()}, garde ton ${NAMES.ultimate.toLowerCase()} pour le bon moment et parle à ton équipe au talkie.` },
];
