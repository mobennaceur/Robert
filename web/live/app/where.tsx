import { useEffect, useRef, useState } from 'preact/hooks';
import type { Address, Point } from '../../../core/domain/geo.ts';
import { findPlaces, PLACES } from '../../../core/live/places.ts';
import { draft, here, mine, role, say, searchRide, show, standAt, type View, view, world } from '../state/app.ts';
import { type Found, inParis, nameOf, recents, remember, search, split } from '../state/where.ts';
import { Act, Dock } from '../ui/dock.tsx';
import { holdKeyboard } from '../ui/keyboard.ts';
import { Head } from '../ui/parts.tsx';
import { map } from './stage.tsx';

type Field = Extract<View, { name: 'where' }>['field'];
/** Ouvre la recherche, clavier compris. À appeler dans le geste même de la personne. */
export function askWhere(field: Field) {
  holdKeyboard();
  show({ name: 'where', field });
}
export const FIRST = ['Gare de Lyon', 'Place d’Italie', 'Trocadéro', 'Porte de Versailles', 'Place de la Nation'];
const somewhere = () => PLACES.filter((p) => FIRST.includes(p.label));
const allowed = (a: Point) => world.value !== 'simulation' || inParis(a);

/** Range un lieu choisi là où il était attendu. */
function take(field: Field | 'me', a: Address, spot?: string) {
  if (field === 'me') {
    standAt(a);
    return show(null);
  }
  if (field === 'home') {
    mine.value = { ...mine.value, home: a };
    return show({ name: 'me' });
  }
  if (field === 'spot') {
    const name = spot ?? 'Maison';
    mine.value = { ...mine.value, spots: [...mine.value.spots.filter((s) => s.name !== name), { name, at: a }] };
    return show({ name: 'me' });
  }
  remember(world.value, a);
  const next = { ...draft.value, from: draft.value.from ?? here.value, [field]: a };
  draft.value = next;
  if (next.from && next.to) return void searchRide(next.from, next.to);
  show({ name: 'where', field: next.from ? 'to' : 'from' });
}

/** Recherche d'un lieu. Les deux champs restent visibles : le départ se corrige sans revenir en arrière. */
export function Where({ field, spot }: { field: Field; spot?: string }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const trip = field === 'from' || field === 'to';
  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    if (text.trim().length < 2) {
      setFound(null);
      setBusy(false);
      return;
    }
    let old = false;
    // Les lieux connus répondent tout de suite ; le service complète.
    setFound({ list: findPlaces(text).filter(allowed), source: 'service' });
    setBusy(true);
    const wait = setTimeout(async () => {
      const r = await search(text.trim(), here.value ?? { lat: 48.86, lon: 2.35 }, allowed);
      if (old) return;
      setFound(r);
      setBusy(false);
    }, 220);
    return () => {
      old = true;
      clearTimeout(wait);
    };
  }, [text]);

  const from = draft.value.from ?? here.value;
  const entry = (which: 'from' | 'to', label: string, value: Address | null) =>
    field === which ? (
      <input
        ref={input}
        class="champ"
        type="search"
        enterkeyhint="search"
        autocomplete="off"
        autocorrect="off"
        aria-label={label}
        placeholder={which === 'to' ? 'Où allez-vous ?' : 'D’où partez-vous ?'}
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
      />
    ) : (
      <button type="button" class="champ" onClick={() => askWhere(which)}>
        {value ? split(value.label)[0] : label}
      </button>
    );
  const known = [
    ...(trip ? mine.value.spots.map((s) => ({ ...s.at, label: `${s.name}, ${split(s.at.label)[0]}` })) : []),
    ...recents(world.value),
    ...(world.value === 'simulation' ? somewhere() : []),
  ].filter((a, i, all) => allowed(a) && all.findIndex((b) => b.label === a.label) === i);
  const list = found ? found.list : known.slice(0, 7);
  return (
    <Dock tone={role.value === 'client' ? 'chaud' : 'froid'} lit={0.2} label="Choisir un lieu" tall>
      <Head
        title={
          field === 'home' ? 'Où rentrez-vous le soir ?' : field === 'spot' ? spot : field === 'from' ? 'Départ' : 'Destination'
        }
        onClose={() => show(field === 'home' || field === 'spot' ? { name: 'me' } : null)}
      />
      {trip ? (
        <div class="trajet">
          {entry('from', 'Départ', from)}
          {entry('to', 'Arrivée', draft.value.to)}
        </div>
      ) : (
        <input
          ref={input}
          class="champ seul"
          type="search"
          autocomplete="off"
          aria-label="Adresse"
          placeholder="Adresse"
          value={text}
          onInput={(e) => setText(e.currentTarget.value)}
        />
      )}
      <ul class="resultats">
        {!text && field !== 'spot' && (
          <li>
            <button type="button" onClick={() => show({ name: 'pick', field: field as 'to' })}>
              <b>Choisir sur la carte</b>
            </button>
          </li>
        )}
        {!text && field === 'from' && here.value && (
          <li>
            <button type="button" onClick={() => take('from', here.value as Address)}>
              <b>Ma position</b>
              <small>{split(here.value.label)[0]}</small>
            </button>
          </li>
        )}
        {list.map((a) => {
          const [name, rest] = split(a.label);
          return (
            <li key={a.label}>
              <button type="button" onClick={() => take(field, a, spot)}>
                <b>{name}</b>
                {rest && <small>{rest}</small>}
              </button>
            </li>
          );
        })}
      </ul>
      {found && !found.list.length && !busy && (
        <p class="doux">
          {world.value === 'simulation'
            ? 'Aucun lieu trouvé dans Paris. La simulation ne connaît que les rues de la capitale.'
            : 'Aucun lieu trouvé. Essayez avec la ville ou le code postal.'}
        </p>
      )}
      {found?.source === 'connus' && <p class="doux">Le service d’adresses ne répond pas. Vous pouvez choisir sur la carte.</p>}
      {busy && !found?.list.length && <p class="doux">Recherche…</p>}
    </Dock>
  );
}

/** Choix d'un point du doigt : la carte bouge, le repère reste au centre. */
export function Pick({ field }: { field: Extract<View, { name: 'pick' }>['field'] }) {
  const [place, setPlace] = useState<Address | null>(null);
  const pin = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!map) return;
    let turn = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const box = pin.current?.getBoundingClientRect();
        if (!box || !map) return;
        const [lon, lat] = map.unproject([box.left + box.width / 2, box.bottom]);
        const mineTurn = ++turn;
        const found = await nameOf({ lon, lat });
        if (mineTurn === turn) setPlace(found);
      }, 280);
    };
    const start = field === 'from' ? draft.value.from : field === 'to' ? draft.value.to : null;
    const center = start ?? here.value;
    if (center) map.go([center.lon, center.lat], { zoom: 15.4, room: { bottom: 200 }, ms: 700 });
    read();
    const stop = map.onMove(read);
    return () => {
      stop();
      clearTimeout(timer);
      turn = -1;
    };
  }, [field]);
  const words = { from: 'Partir d’ici', to: 'Aller ici', home: 'C’est chez moi', me: 'Me placer ici' };
  return (
    <>
      <div class="repere" ref={pin} aria-hidden="true">
        <svg viewBox="0 0 44 64">
          <path class="tige" d="M22 60V40" />
          <circle cx="22" cy="21" r="16" />
        </svg>
      </div>
      <Dock tone={role.value === 'client' ? 'chaud' : 'froid'} lit={0.3} label="Choisir sur la carte">
        <Head
          title={place ? split(place.label)[0] : 'Déplacez la carte'}
          onClose={() => show(view.value && field !== 'me' && field !== 'home' ? { name: 'where', field } : null)}
        />
        <Act
          tone={role.value === 'client' ? 'chaud' : 'froid'}
          onClick={() => {
            if (!place) return;
            if (!allowed(place)) return say('La simulation ne connaît que les rues de Paris.');
            take(field, place);
          }}
        >
          {words[field]}
        </Act>
      </Dock>
    </>
  );
}
