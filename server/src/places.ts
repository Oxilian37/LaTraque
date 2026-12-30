import type { LatLng } from '../../shared/geo';
import type { Place } from './game';

const KINDS: [string, string, string][] = [
  ['amenity', 'fountain', 'Fontaine'],
  ['amenity', 'drinking_water', 'Point d’eau'],
  ['amenity', 'post_box', 'Boîte aux lettres'],
  ['amenity', 'bicycle_rental', 'Station de vélos'],
  ['amenity', 'library', 'Bibliothèque'],
  ['amenity', 'theatre', 'Théâtre'],
  ['amenity', 'clock', 'Horloge publique'],
  ['tourism', 'artwork', 'Œuvre d’art'],
  ['tourism', 'viewpoint', 'Point de vue'],
  ['tourism', 'information', 'Panneau d’information'],
  ['historic', 'wayside_cross', 'Croix de chemin'],
  ['historic', 'castle', 'Château'],
  ['amenity', 'townhall', 'Mairie'],
  ['amenity', 'marketplace', 'Marché'],
  ['tourism', 'museum', 'Musée'],
  ['historic', 'memorial', 'Mémorial'],
  ['historic', 'monument', 'Monument'],
  ['leisure', 'park', 'Parc'],
  ['leisure', 'garden', 'Jardin public'],
  ['leisure', 'bandstand', 'Kiosque'],
  ['leisure', 'fitness_station', 'Agrès sportifs'],
  ['man_made', 'obelisk', 'Obélisque'],
  ['place', 'square', 'Place'],
];

export function overpassQuery(c: LatLng, radius: number) {
  const around = `(around:${Math.round(radius)},${c.lat.toFixed(5)},${c.lng.toFixed(5)})`;
  const groups = new Map<string, string[]>();
  for (const [k, v] of KINDS) groups.set(k, [...(groups.get(k) ?? []), v]);
  const parts = [...groups].map(([k, vs]) => `${k === 'amenity' || k === 'man_made' ? 'node' : 'nw'}${around}["${k}"~"^(${vs.join('|')})$"];`);
  return `[out:json][timeout:20];(${parts.join('')});out center 400;`;
}

interface El { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }

export function parsePlaces(elements: El[]): (Place & { named: boolean })[] {
  const out: (Place & { named: boolean })[] = [];
  for (const e of elements) {
    const lat = e.lat ?? e.center?.lat;
    const lng = e.lon ?? e.center?.lon;
    const t = e.tags ?? {};
    if (lat === undefined || lng === undefined) continue;
    if (['private', 'no', 'customers'].includes(t.access)) continue;
    const kind = KINDS.find(([k, v]) => t[k] === v);
    if (!kind) continue;
    const name = t['name:fr'] ?? t.name;
    out.push({ key: `osm:${e.type}/${e.id}`, lat, lng, name: (name ?? kind[2]).slice(0, 60), named: !!name });
  }
  // Les lieux nommés d'abord, plus faciles à reconnaître.
  return out.sort((a, b) => Number(b.named) - Number(a.named));
}

const UA = { 'user-agent': 'LaTraque/1.0 (jeu prive entre amis)' };
const cache = new Map<string, { at: number; places: Promise<Place[]> }>();

async function fromOverpass(url: string, c: LatLng, radius: number, signal: AbortSignal): Promise<Place[]> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...UA },
    body: 'data=' + encodeURIComponent(overpassQuery(c, radius)),
    signal,
  });
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  const all = parsePlaces(((await res.json()) as { elements: El[] }).elements ?? []);
  const named = all.filter((p) => p.named);
  return (named.length >= 12 ? named : all).map(({ named: _n, ...p }) => p);
}

/** Secours : Nominatim, lui aussi fondé sur OpenStreetMap, à une requête par seconde. */
async function fromNominatim(base: string, c: LatLng, radius: number, timeoutMs: number): Promise<Place[]> {
  const dLat = radius / 111320;
  const dLng = dLat / Math.cos((c.lat * Math.PI) / 180);
  const box = [c.lng - dLng, c.lat + dLat, c.lng + dLng, c.lat - dLat].map((x) => x.toFixed(5)).join(',');
  const out: El[] = [];
  for (const q of ['park', 'fountain', 'monument', 'museum', 'library']) {
    try {
      const res = await fetch(`${base}?q=${q}&format=jsonv2&bounded=1&viewbox=${box}&limit=15&accept-language=fr`, { headers: UA, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) break;
      for (const r of (await res.json()) as { osm_type: string; osm_id: number; lat: string; lon: string; category: string; type: string; name: string }[]) {
        out.push({ type: r.osm_type, id: r.osm_id, lat: +r.lat, lon: +r.lon, tags: { [r.category]: r.type, ...(r.name ? { name: r.name } : {}) } });
      }
    } catch { break; }
    if (out.length >= 20) break;
    await new Promise((r) => setTimeout(r, 1100));
  }
  return parsePlaces(out).map(({ named: _n, ...p }) => p);
}

export function fetchPlaces(c: LatLng, radius: number, urls: string[], timeoutMs: number, nominatim?: string, onPartial?: (p: Place[]) => void): Promise<Place[]> {
  const k = `${c.lat.toFixed(3)},${c.lng.toFixed(3)},${Math.round(radius)}`;
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < 3600000) return hit.places;
  const places = (async () => {
    const ctl = new AbortController();
    const signal = AbortSignal.any([ctl.signal, AbortSignal.timeout(timeoutMs)]);
    let alt: Promise<Place[]> | null = null;
    const fallback = () => (alt ??= nominatim ? fromNominatim(nominatim, c, radius, 6000) : Promise.resolve([]));
    // Si Overpass tarde, Nominatim fournit des lieux en attendant.
    const early = setTimeout(() => { fallback().then((p) => { if (p.length && !ctl.signal.aborted) onPartial?.(p); }); }, 3000);
    try {
      // Les miroirs sont sollicités en décalé ; la première réponse l'emporte.
      return await Promise.any(urls.map((u, i) => new Promise((r) => setTimeout(r, i * 2500)).then(() => {
        signal.throwIfAborted();
        return fromOverpass(u, c, radius, signal);
      })));
    } catch {
      const p = await fallback();
      if (!p.length) cache.delete(k);
      return p;
    } finally { clearTimeout(early); ctl.abort(); }
  })();
  if (cache.size > 200) cache.clear();
  cache.set(k, { at: Date.now(), places });
  return places;
}
