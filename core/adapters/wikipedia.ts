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
    ggslimit: '10',
    prop: 'extracts|pageimages|info|coordinates',
    exintro: '1',
    explaintext: '1',
    exsentences: '2',
    exlimit: '10',
    piprop: 'thumbnail',
    pithumbsize: '400',
    inprop: 'url',
    format: 'json',
    origin: '*',
  })}`;

// Les gares, stations et voies n'intéressent pas un passager : elles sont écartées.
const DULL = /^(gare|station|ligne|rue|boulevard|avenue|autoroute|canton|arrondissement|liste|quartier|lycée|collège)\b/i;

// On regarde la ville pour le plaisir, parfois avec un enfant. Accidents, crimes et deuils ne sont pas racontés au passager,
// même quand ils ont marqué le lieu.
const SAD_EVENT =
  /^(accident|affaire|attaque|bombardement|catastrophe|crash|déraillement|disparition|effondrement|enlèvement|explosion|exécution|incendie|mort|naufrage|prise d.otage|rafle|émeute)s?(?!\p{L})/iu;
const SAD_WORD =
  /(?<!\p{L})((attentat|terroris|assassin|meurtr|massacr|fusill|tuerie|victime|otage|suicid|déport|nazi|guillotin|supplici|tortur|cadavre|noyad|prostitu|érotis|pornograph)\p{L}*|tuée?s?|tuent|morte?s?|mortel(le)?s?|meurt|mourut|décès|décède|décédée?s?|blessée?s?|viols?|violée?s?|crimes?|criminel(le)?s?|maisons? closes?)(?!\p{L})/iu;
const sad = (title: string, text: string) => SAD_EVENT.test(title) || SAD_WORD.test(title) || SAD_WORD.test(text);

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
        if (!c || !page.extract || DULL.test(page.title) || sad(page.title, page.extract) || out.has(page.title)) continue;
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
