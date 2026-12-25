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
// Leur première phrase les trahit aussi quand le titre ne dit rien : « La place Kossuth est une voie du 9e arrondissement ».
const PLAIN =
  /(?<!\p{L})est (une?|la|le) (ancienne? )?(station|gare|voie|rue|impasse|ligne|société|entreprise|agence|circonscription|ambassade|représentation diplomatique)(?!\p{L})/iu;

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
    // Chaque point garde sa part : sans cela, les premières rues du trajet prenaient toute la place.
    const share = Math.max(1, Math.floor(8 / points.length));
    const taken = new Map<string, Sight>();
    answers.forEach((a, i) => {
      if (a.status !== 'fulfilled') return;
      const here: { sight: Sight; worth: number; away: number }[] = [];
      for (const page of Object.values<any>(a.value.query?.pages ?? {})) {
        const c = page.coordinates?.[0];
        const text = String(page.extract ?? '').trim();
        if (!c || !text || taken.has(page.fullurl) || DULL.test(page.title) || PLAIN.test(text) || sad(page.title, text))
          continue;
        here.push({
          sight: {
            // « Hôtel Thellusson (Paris) » : la précision entre parenthèses sert à l'encyclopédie, pas à l'oreille.
            title: String(page.title).replace(/ \([^()]*\)$/, ''),
            text,
            url: page.fullurl,
            image: page.thumbnail?.source ?? null,
            lat: c.lat,
            lon: c.lon,
          },
          // Un lieu photographié et décrit en deux vraies phrases passe devant.
          worth: (page.thumbnail ? 2 : 0) + Math.min(2, text.length / 160),
          away: distanceM(points[i], { lat: c.lat, lon: c.lon }),
        });
      }
      here.sort((x, y) => y.worth - x.worth || x.away - y.away);
      for (const { sight } of here.slice(0, share).sort((x, y) => x.away - y.away)) taken.set(sight.url, sight);
    });
    return [...taken.values()];
  },
});
