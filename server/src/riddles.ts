export interface Riddle {
  kind: string;
  prompt: string;
  choices: string[];
  answer: number;
}
export type Rng = () => number;

const pick = <T>(a: readonly T[], r: Rng): T => a[Math.floor(r() * a.length)];
const int = (a: number, b: number, r: Rng) => a + Math.floor(r() * (b - a + 1));

export function shuffle<T>(a: readonly T[], r: Rng): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function build(kind: string, prompt: string, good: string, bad: string[], r: Rng): Riddle {
  const choices = shuffle([good, ...[...new Set(bad)].filter((b) => b !== good).slice(0, 3)], r);
  return { kind, prompt, choices, answer: choices.indexOf(good) };
}

function numChoices(good: number, r: Rng, spread = 6): string[] {
  const set = new Set<number>();
  while (set.size < 3) {
    const d = int(1, spread, r) * (r() < 0.5 ? -1 : 1);
    if (good + d >= 0) set.add(good + d);
  }
  return [...set].map(String);
}

const CLASSIC: [string, string, string[]][] = [
  ['Plus j’avance, plus je raccourcis. On me souffle les jours de fête.', 'Une bougie', ['Une ombre', 'Un sifflet', 'Une route']],
  ['Je te suis le jour et je disparais à midi sous tes pieds.', 'Ton ombre', ['Ton écho', 'Ton reflet', 'Ton souffle']],
  ['J’ai des aiguilles mais je ne pique pas, et je tourne sans avancer.', 'Une horloge', ['Un hérisson', 'Un sapin', 'Une toupie']],
  ['On me remplit de trous et pourtant je retiens l’eau.', 'Une éponge', ['Une passoire', 'Un filet', 'Un seau']],
  ['Je monte quand la pluie descend.', 'Un parapluie', ['Un nuage', 'Un cerf-volant', 'Une flaque']],
  ['Je parle sans bouche et je réponds toujours en dernier.', 'L’écho', ['Le vent', 'Le tonnerre', 'La radio']],
  ['Plus on m’enlève, plus je grandis.', 'Un trou', ['Un arbre', 'Un tas de sable', 'Un ballon']],
  ['J’ai des villes sans maisons, des forêts sans arbres et des mers sans eau.', 'Une carte', ['Un rêve', 'Un désert', 'Un miroir']],
  ['Je suis à toi, mais les autres m’utilisent bien plus souvent.', 'Ton prénom', ['Ton vélo', 'Ton téléphone', 'Ta voix']],
  ['Je traverse les vitres sans jamais les casser.', 'La lumière', ['Le vent', 'La pluie', 'Un caillou']],
  ['Qu’est-ce qui peut faire le tour du monde en restant dans un coin ?', 'Un timbre', ['Une araignée', 'Une boussole', 'Un balai']],
  ['Je n’ai qu’un pied et je porte un chapeau sous les arbres.', 'Un champignon', ['Un épouvantail', 'Un flamant', 'Un lampadaire']],
  ['Plus je sèche, plus je suis mouillée.', 'Une serviette', ['Une route', 'Une écharpe', 'Une vitre']],
  ['Je commence la nuit et je finis le matin.', 'La lettre N', ['L’aube', 'La lune', 'Le coq']],
  ['On me jette quand on a besoin de moi et on me remonte quand on a fini.', 'Une ancre', ['Un dé', 'Un ballon', 'Une clé']],
  ['J’ai un lit mais je ne dors jamais, une bouche mais je ne mange pas.', 'Un fleuve', ['Un hôtel', 'Un volcan', 'Un four']],
];

const WORDS = ['PHARE', 'FORET', 'TRACE', 'OMBRE', 'LUEUR', 'FALAISE', 'SENTIER', 'CABANE', 'RIVIERE', 'BOUSSOLE', 'LANTERNE', 'RENARD'];
const caesar = (w: string, k: number) => [...w].map((c) => String.fromCharCode(((c.charCodeAt(0) - 65 + k + 26) % 26) + 65)).join('');
const PEOPLE = ['Alix', 'Basile', 'Côme', 'Dina', 'Eden', 'Fanny', 'Gaspard', 'Inès'];

const generators: ((r: Rng) => Riddle)[] = [
  (r) => {
    const [q, a, b] = pick(CLASSIC, r);
    return build('Devinette', q, a, b, r);
  },
  (r) => {
    const type = int(0, 3, r);
    let s: number[];
    if (type === 0) { const a = int(2, 20, r), d = int(3, 9, r); s = [0, 1, 2, 3, 4].map((i) => a + i * d); }
    else if (type === 1) { const a = int(1, 5, r), m = int(2, 3, r); s = [0, 1, 2, 3, 4].map((i) => a * m ** i); }
    else if (type === 2) { s = [int(1, 4, r), int(3, 7, r)]; while (s.length < 5) s.push(s[s.length - 1] + s[s.length - 2]); }
    else { const a = int(1, 6, r); s = [0, 1, 2, 3, 4].map((i) => (a + i) ** 2); }
    const good = s[4];
    return build('Suite logique', `Quel nombre vient ensuite ? ${s.slice(0, 4).join(' · ')} · ?`, String(good), numChoices(good, r, 8), r);
  },
  (r) => {
    const words = shuffle(WORDS, r);
    const k = int(1, 3, r);
    return build('Message chiffré', `Chaque lettre a été avancée de ${k} rang${k > 1 ? 's' : ''} dans l’alphabet (A devient ${caesar('A', k)}). Déchiffre : ${caesar(words[0], k)}`, words[0], words.slice(1, 4), r);
  },
  (r) => {
    const [a, b, c, d] = shuffle(PEOPLE, r);
    const order = [a, b, c, d];
    const clues = shuffle([`${a} est arrivé avant ${b}.`, `${c} est arrivé juste après ${b}.`, `${d} est arrivé après ${c}.`], r);
    const idx = int(1, 2, r);
    return build('Déduction', `${clues.join(' ')} Qui est arrivé ${idx === 1 ? 'deuxième' : 'troisième'} ?`, order[idx], order, r);
  },
  (r) => {
    const speed = pick([3, 4, 5, 6], r);
    const mins = pick([10, 20, 30, 40], r);
    const m = (speed * 1000 * mins) / 60;
    return build('Calcul de terrain', `Tu marches à ${speed} km/h pendant ${mins} minutes. Quelle distance parcours-tu ?`, `${m} m`, [m + 500, m - 250, m * 2, m + 1000].map((x) => `${x} m`), r);
  },
  (r) => {
    const dirs = ['nord', 'est', 'sud', 'ouest'];
    const start = int(0, 3, r);
    let cur = start;
    const steps: string[] = [];
    for (let i = 0; i < 3; i++) {
      const [txt, d] = pick([['un quart de tour à droite', 1], ['un quart de tour à gauche', 3], ['un demi-tour', 2]] as const, r);
      steps.push(txt);
      cur = (cur + d) % 4;
    }
    return build('Orientation', `Tu regardes vers ${start % 2 ? 'l’' : 'le '}${dirs[start]}. Tu fais ${steps.join(', puis ')}. Vers où regardes-tu ?`, dirs[cur], dirs, r);
  },
  (r) => {
    const code = [int(1, 9, r), int(0, 9, r), int(0, 9, r)];
    while (new Set(code).size < 3) code[int(1, 2, r)] = int(0, 9, r);
    const s = code.join('');
    const others = new Set<string>();
    while (others.size < 3) {
      const c = [...code];
      const i = int(0, 2, r);
      c[i] = (c[i] + int(1, 8, r)) % 10;
      if (c[0] === 0) c[0] = 1;
      if (c.join('') !== s) others.add(c.join(''));
    }
    return build('Cadenas', `Le premier chiffre vaut ${code[0]}. Le deuxième vaut ${Math.abs(code[1] - code[0])} de ${code[1] > code[0] ? 'plus' : 'moins'} que le premier. La somme des trois chiffres vaut ${code[0] + code[1] + code[2]}. Quel est le code ?`, s, [...others], r);
  },
];

export function makeRiddle(r: Rng, avoidKind?: string): Riddle {
  let out = pick(generators, r)(r);
  for (let i = 0; i < 5 && out.kind === avoidKind; i++) out = pick(generators, r)(r);
  return out;
}
