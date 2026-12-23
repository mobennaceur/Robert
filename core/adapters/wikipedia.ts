import type { Point } from '../domain/geo.ts';
import { distanceM } from '../domain/geo.ts';
import type { Sight, Sights } from '../ports.ts';

/** Lieux à voir, tirés de Wikipédia en français (CC BY-SA). Demandés seulement quand le client ouvre la rubrique. */
const url = (p: Point, radius: number) =>
  `https://fr.wikipedia.org/w/api.php?${new URLSearchParams({
    action: 'query',
    generator: 'geosearch',
    ggscoord: `${p.lat.toFixed(4)}|${p.lon.toFixed(4)}`,
    ggsradius: String(Math.min(10_000, Math.max(10, radius))),
    ggslimit: '5',
    prop: 'extracts|pageimages|info|coordinates',
    exintro: '1',
    explaintext: '1',
    exsentences: '2',
    exlimit: '5',
    piprop: 'thumbnail',
    pithumbsize: '400',
    inprop: 'url',
    format: 'json',
    origin: '*',
  })}`;

// Les gares, stations et voies n'intéressent pas un passager : elles sont écartées.
const DULL = /^(gare|station|ligne|rue|boulevard|avenue|autoroute|canton|arrondissement|liste|quartier|lycée|collège)\b/i;

/** `agent` : Wikipédia demande à un serveur de dire qui il est, faute de quoi il est freiné. Un navigateur se présente déjà seul. */
export const makeWikipedia = (agent?: string): Sights => ({
  async around(points, radiusM) {
    const answers = await Promise.allSettled(
      points.map(async (p) => {
        const r = await fetch(url(p, radiusM), {
          signal: AbortSignal.timeout(8_000),
          headers: agent ? { 'user-agent': agent } : {},
        });
        if (!r.ok) throw new Error(`Wikipédia, statut ${r.status}`);
        return (await r.json()) as any;
      }),
    );
    const out = new Map<string, Sight & { order: number }>();
    answers.forEach((a, i) => {
      if (a.status !== 'fulfilled') return;
      for (const page of Object.values<any>(a.value.query?.pages ?? {})) {
        const c = page.coordinates?.[0];
        if (!c || !page.extract || DULL.test(page.title) || out.has(page.title)) continue;
        out.set(page.title, {
          title: page.title,
          text: String(page.extract).trim(),
          url: page.fullurl,
          image: page.thumbnail?.source ?? null,
          lat: c.lat,
          lon: c.lon,
          order: i * 100_000 + distanceM(points[i], { lat: c.lat, lon: c.lon }),
        });
      }
    });
    return [...out.values()]
      .sort((a, b) => a.order - b.order)
      .slice(0, 8)
      .map(({ order: _o, ...s }) => s);
  },
});
