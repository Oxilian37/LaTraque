// Calculs de placement autour du clavier, sans dépendance à React Native.

/** Espace gardé au-dessus du champ actif, pour voir son libellé. */
const ABOVE = 36;
/** Espace gardé sous le champ actif, pour atteindre le bouton qui le suit quand la place le permet. */
const BELOW = 76;
/** En dessous, un écart vient d'un arrondi ou d'une barre système. */
const NOISE = 60;

export type Metrics = { screenY: number; height: number };
/** Bas de la fenêtre et hauteur de la barre de navigation, clavier fermé. */
export type Rest = { bottom: number; nav: number };

/**
 * Haut du clavier dans la fenêtre, ou null s'il est fermé.
 * Sur Android, `screenY` vient de getWindowVisibleDisplayFrame et `height` des marges du clavier,
 * hors barre de navigation. Si `screenY` ignore le clavier, on se rabat sur `height`.
 */
export function keyboardTopOf(m: Metrics | null | undefined, android: boolean, rest: Rest | null): number | null {
  if (!m || !(m.height > 0)) return null;
  const y = m.screenY > 0 ? m.screenY : null;
  if (!android || !rest) return y;
  const byHeight = rest.bottom - rest.nav - m.height;
  if (byHeight <= 0) return y;
  if (y === null || y - byHeight > Math.max(NOISE, m.height / 2)) return byHeight;
  return y;
}

/** Hauteur à réserver au bas d'un conteneur pour qu'il s'arrête au clavier. */
export function keyboardInset(top: number | null, bottom: number, android: boolean, rest: Rest | null): number {
  if (top === null || bottom <= 0) return 0;
  const covered = Math.max(0, Math.round(bottom - top));
  if (!android) return covered;
  // Le système ou le code natif a déjà réduit la fenêtre : rien à ajouter.
  if (rest && rest.bottom - bottom > NOISE) return 0;
  return covered > NOISE ? covered : 0;
}

/** Décalage de défilement qui garde le champ visible, avec ses marges si possible. */
export function revealOffset(offset: number, view: number, content: number, top: number, height: number) {
  const room = Math.max(0, view - height);
  const above = Math.min(ABOVE, room / 2);
  const below = Math.min(BELOW, room - above);
  let y = offset;
  if (top + height + below > y + view) y = top + height + below - view;
  if (top - above < y) y = top - above;
  return Math.max(0, Math.min(y, content - view));
}
