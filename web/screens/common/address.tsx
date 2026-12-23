import { useEffect, useState } from 'preact/hooks';
import type { Address } from '../../../core/domain/geo.ts';
import { Button, Field, Loading, Notice, Row, Sheet, toast, toastError } from '../../design/ui.tsx';
import { place, town } from '../../format.ts';
import { position } from '../../platform/native.ts';
import { call, me, useData } from '../../platform/session.ts';
import { pocket } from '../../platform/storage.ts';

const RECENT = 'recent';
const recent = (): Address[] => {
  try {
    return JSON.parse(pocket.get(RECENT) ?? '[]');
  } catch {
    return [];
  }
};
const remember = (a: Address) =>
  pocket.set(RECENT, JSON.stringify([a, ...recent().filter((x) => x.label !== a.label)].slice(0, 6)));

/** Choix d'une adresse : position du téléphone, adresses enregistrées, dernières recherches, puis recherche libre. */
export function AddressSheet(p: {
  open: boolean;
  title: string;
  near?: Address | null;
  locate?: boolean;
  onClose: () => void;
  onPick: (a: Address) => void;
}) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<Address[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const places = useData('places.list', me.value?.client ? {} : null);
  useEffect(() => {
    if (p.open) {
      setText('');
      setFound(null);
    }
  }, [p.open]);
  useEffect(() => {
    setProblem(null);
    if (text.trim().length < 3) {
      setFound(null);
      setBusy(false);
      return;
    }
    let old = false;
    setBusy(true);
    const wait = setTimeout(() => {
      call('geo.search', { text: text.trim(), lat: p.near?.lat ?? 48.86, lon: p.near?.lon ?? 2.35 })
        .then((r) => !old && setFound(r))
        .catch((e) => {
          if (old) return;
          setFound(null);
          setProblem(e?.code ? e.message : 'La recherche a échoué.');
        })
        .finally(() => !old && setBusy(false));
    }, 260);
    return () => {
      old = true;
      clearTimeout(wait);
    };
  }, [text, attempt]);

  const pick = (a: Address) => {
    remember(a);
    p.onPick(a);
    p.onClose();
  };
  const here = async () => {
    setBusy(true);
    try {
      const at = await position();
      const { address } = await call('geo.reverse', at);
      pick(address ?? { label: 'Ma position', ...at });
    } finally {
      setBusy(false);
    }
  };
  const row = (a: Address, icon: 'pin' | 'home' | 'work' | 'clock', title = place(a.label), text = town(a.label)) => (
    <Row
      key={`${icon}${a.label}${title}`}
      icon={icon}
      title={title}
      text={text || undefined}
      end={null}
      onClick={() => pick(a)}
    />
  );
  const last = recent();
  return (
    <Sheet open={p.open} onClose={p.onClose} title={p.title} tall>
      <Field
        label="Adresse, gare, aéroport ou hôtel"
        type="search"
        value={text}
        onInput={setText}
        autoFocus
        autoComplete="off"
        enterKeyHint="search"
      />
      {busy && <Loading />}
      {problem && !busy && (
        <div class="pile pile-2" style={{ marginTop: 16 }} role="alert">
          <Notice icon="alert">{problem}</Notice>
          <Button kind="calme" onClick={() => setAttempt((n) => n + 1)}>
            Relancer la recherche
          </Button>
        </div>
      )}
      <div style={{ marginTop: 12 }}>
        {found
          ? found.length
            ? found.map((a) => row(a, 'pin'))
            : !busy && <p class="vide">Aucun lieu trouvé. Essayez avec la ville ou le code postal.</p>
          : !busy && (
              <>
                {p.locate && (
                  <Row
                    icon="locate"
                    title="Ma position"
                    text="Demandée une seule fois, à cet instant"
                    end={null}
                    onClick={here}
                  />
                )}
                {places.data?.map((x) =>
                  row(
                    { label: x.address, lat: x.lat, lon: x.lon },
                    /bureau|travail/i.test(x.label) ? 'work' : 'home',
                    x.label,
                    place(x.address),
                  ),
                )}
                {last.map((a) => row(a, 'clock'))}
              </>
            )}
      </div>
    </Sheet>
  );
}

/** Enregistre une adresse sous un nom court. */
export function SavePlace(p: { open: boolean; onClose: () => void }) {
  const [label, setLabel] = useState('');
  const [at, setAt] = useState<Address | null>(null);
  const [search, setSearch] = useState(false);
  useEffect(() => {
    if (p.open) {
      setLabel('');
      setAt(null);
    }
  }, [p.open]);
  const save = async () => {
    if (!at) return;
    await call('places.save', { label, address: at.label, lat: at.lat, lon: at.lon });
    toast(`« ${label} » est enregistrée.`);
    p.onClose();
  };
  return (
    <>
      <Sheet
        open={p.open && !search}
        onClose={p.onClose}
        title="Nouvelle adresse"
        footer={
          <button type="button" class="bouton" disabled={!at || !label.trim()} onClick={() => save().catch(toastError)}>
            Enregistrer
          </button>
        }
      >
        <div class="pile pile-5">
          <Field label="Nom" value={label} onInput={setLabel} placeholder="Maison, bureau, parents" maxLength={60} />
          <Row
            icon="pin"
            title={at ? place(at.label) : 'Choisir l’adresse'}
            text={at ? town(at.label) : undefined}
            onClick={() => setSearch(true)}
          />
        </div>
      </Sheet>
      <AddressSheet open={search} title="Adresse à enregistrer" locate onClose={() => setSearch(false)} onPick={setAt} />
    </>
  );
}
