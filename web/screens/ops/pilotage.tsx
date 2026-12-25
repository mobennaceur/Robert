import { useState } from 'preact/hooks';
import type { Output } from '../../../core/api/index.ts';
import type { RideView } from '../../../core/api/lib.ts';
import type { Check } from '../../../core/domain/pilot.ts';
import { csv } from '../../csv.ts';
import { NAME } from '../../design/brand.tsx';
import { Gauge } from '../../design/ribbon.tsx';
import { Button, confirm, Field, Loading, Notice, Row, Sheet, Switch, toast } from '../../design/ui.tsx';
import { euros, percent, phone, plural } from '../../format.ts';
import { saveFile } from '../../platform/native.ts';
import { call, mode, space, useData } from '../../platform/session.ts';
import { RideCard } from '../common/ride-parts.tsx';
import { Screen } from '../common/screen.tsx';
import { PartnerSheet } from './partner.tsx';

type Home = Output<'ops.overview'>;

const CHECK: Record<string, [string, string]> = {
  clients: ['Chauffeurs avec 8 clients amenés', 'Le client doit avoir réservé au moins une fois'],
  rides: ['Courses payées', 'Terminées et marquées payées'],
  price: ['Prix moyen payé', 'TTC, sur les courses payées'],
  relay: ['Relais qui trouvent un confrère', 'Part des demandes passées à un autre chauffeur'],
  companies: ['Entreprises actives', 'Compte accepté et au moins une réservation'],
  hourly: ['Chauffeurs mieux payés à l’heure', 'Comparé à leur revenu habituel déclaré'],
  commitments: ['Chauffeurs prêts à s’engager', 'Formule choisie dans l’écran Revenus'],
};
const show = (c: Check, v: number) =>
  c.unit === 'rate' ? percent(v) : c.unit === 'cents' ? euros(v, { round: true }) : v.toLocaleString('fr-FR');

/** Outil interne : ce qui attend une décision, puis l'avancement du test terrain. */
export function Pilotage() {
  const { data: d, error } = useData('ops.overview');
  const parent = space.value === 'driver' ? 'agenda' : 'reserver';
  if (!d)
    return (
      <Screen cap="Pilotage" parent={parent} right={<span />}>
        {error ? <p class="vide">{error.message}</p> : <Loading />}
      </Screen>
    );
  const files = d.drivers.filter((x) => x.status === 'submitted' || x.pending > 0);
  const companies = d.companies.filter((c) => c.status === 'pending');
  const unsolved = d.stuck.filter((r) => r.status === 'unassigned');
  const waiting = d.stuck.filter((r) => r.status === 'requested');
  const todo = unsolved.length + files.length + companies.length + d.tickets.length;
  return (
    <Screen
      cap="Pilotage"
      parent={parent}
      right={<span />}
      title={todo ? `${todo} à traiter` : 'Rien à traiter'}
      sub={
        mode.value === 'local'
          ? `Ce téléphone est sa propre plateforme : vous tenez aussi le rôle de l’équipe ${NAME}.`
          : undefined
      }
    >
      <div class="grille-pilotage section">
        <div>
          {unsolved.length > 0 && (
            <Group title="Courses sans chauffeur">
              <ul class="liste">
                {unsolved.map((r) => (
                  <li key={r.id}>
                    <Stuck ride={r} />
                  </li>
                ))}
              </ul>
            </Group>
          )}
          {files.length > 0 && (
            <Group title="Dossiers à vérifier">
              {files.map((f) => (
                <Row
                  key={f.id}
                  icon="doc"
                  title={f.name}
                  text={`${plural(f.pending, 'pièce')} en attente`}
                  href={`#/pilotage/chauffeur/${f.id}`}
                />
              ))}
            </Group>
          )}
          {companies.map((c) => (
            <Company key={c.id} company={c} />
          ))}
          {d.tickets.length > 0 && (
            <Group title="Signalements">
              {d.tickets.map((t) => (
                <Ticket key={t.id} ticket={t} />
              ))}
            </Group>
          )}
          <Group title="Test terrain">
            <p class="petit doux" style={{ marginBottom: 14 }}>
              {d.pilot.drivers} chauffeur{d.pilot.drivers > 1 ? 's' : ''} accepté{d.pilot.drivers > 1 ? 's' : ''} sur{' '}
              {d.pilot.target}. Le projet continue si les sept mesures atteignent leur cible.
              {d.pilot.excluded > 0 &&
                ` ${plural(d.pilot.excluded, 'course fictive est exclue', 'courses fictives sont exclues')} du calcul.`}
            </p>
            <div class="pile pile-5">
              {d.checks.map((c) => (
                <div key={c.id}>
                  <div class="rang entre haut" style={{ marginBottom: 8 }}>
                    <span class="plein">
                      {CHECK[c.id][0]}
                      <span class="petit doux" style={{ display: 'block' }}>
                        {CHECK[c.id][1]}
                      </span>
                    </span>
                    <span class={`chiffres fort ${c.ok ? 'cyan' : ''}`} style={{ whiteSpace: 'nowrap' }}>
                      {show(c, c.value)} / {show(c, c.target)}
                    </span>
                  </div>
                  <Gauge
                    cool={c.ok}
                    value={c.value}
                    max={c.target}
                    height={6}
                    label={`${show(c, c.value)} sur ${show(c, c.target)}`}
                  />
                </div>
              ))}
            </div>
          </Group>
        </div>
        <div>
          {waiting.length > 0 && (
            <Group title="En attente d’une réponse">
              <ul class="liste">
                {waiting.map((r) => (
                  <li key={r.id}>
                    <RideCard ride={r} href={`#/pilotage/course/${r.id}`} />
                  </li>
                ))}
              </ul>
            </Group>
          )}
          {d.upcoming.length > 0 && (
            <Group title="Courses confirmées">
              <ul class="liste">
                {d.upcoming.slice(0, 6).map((r) => (
                  <li key={r.id}>
                    <RideCard
                      ride={r}
                      href={`#/pilotage/course/${r.id}`}
                      end={`${r.passenger.name}, avec ${r.driver?.name ?? ''}`}
                    />
                  </li>
                ))}
              </ul>
            </Group>
          )}
          <Group title="Chauffeurs">
            {d.drivers.map((f) => (
              <Row
                key={f.id}
                title={
                  <>
                    {f.name} {f.fictional && <span class="petit doux">fictif</span>}
                  </>
                }
                text={`${STATE[f.status] ?? f.status}, ${plural(f.clients, 'client')}${f.paused ? ', en pause' : ''}`}
                href={`#/pilotage/chauffeur/${f.id}`}
              />
            ))}
            {!d.drivers.length && <p class="doux">Aucun chauffeur inscrit.</p>}
          </Group>
          <Partners list={d.partners} />
          <Group title="Cagnotte de fidélité">
            <div class="rang entre" style={{ minHeight: 40 }}>
              <span class="doux">Alimentée</span>
              <span class="chiffres">{euros(d.fund.fed)}</span>
            </div>
            <div class="rang entre" style={{ minHeight: 40 }}>
              <span class="doux">Dépensée</span>
              <span class="chiffres">{euros(d.fund.spent)}</span>
            </div>
            <div class="rang entre fort" style={{ minHeight: 40 }}>
              <span>Disponible, hors bons promis</span>
              <span class="chiffres">{euros(d.fund.total - d.fund.promised)}</span>
            </div>
            <div class="rang entre" style={{ minHeight: 40 }}>
              <span class="doux">Points en circulation, clients et chauffeurs</span>
              <span class="chiffres">
                {d.points.client.toLocaleString('fr-FR')} et {d.points.driver.toLocaleString('fr-FR')}
              </span>
            </div>
            <div class="rang entre" style={{ minHeight: 40 }}>
              <span class="doux">Leur coût à l’usage attendu, puis tous échangés</span>
              <span class="chiffres">
                {euros(d.points.expected)} et {euros(d.points.worst)}
              </span>
            </div>
            {d.fund.total - d.fund.promised < d.points.expected && (
              <p class="petit doux">
                La cagnotte ne couvre pas encore l’usage attendu : des avantages attendront. Rien n’est promis au-delà.
              </p>
            )}
          </Group>
          <Flags flags={d.flags} />
          <Exports />
        </div>
      </div>
    </Screen>
  );
}

export const STATE: Record<string, string> = {
  draft: 'Dossier incomplet',
  submitted: 'À vérifier',
  verified: 'Accepté',
  suspended: 'Suspendu',
  closed: 'Fermé',
};

export const Group = (p: { title: string; children: preact.ComponentChildren }) => (
  <section style={{ marginBottom: 32 }}>
    <h2 class="intertitre">{p.title}</h2>
    {p.children}
  </section>
);

function Stuck({ ride: r }: { ride: RideView }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <RideCard ride={r} href={`#/pilotage/course/${r.id}`} end={r.asked ? `Demandé à ${r.asked.name}` : r.passenger.name} />
      {r.status === 'unassigned' && (
        <div class="paire" style={{ marginTop: 8 }}>
          <Button small onClick={() => setOpen(true)}>
            Trouver une solution
          </Button>
          {r.passenger.phone && (
            <Button small kind="calme" icon="phone" href={`tel:${r.passenger.phone}`}>
              Client
            </Button>
          )}
        </div>
      )}
      <SolveSheet ride={r} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Garantie de solution : un chauffeur joint par téléphone, ou un taxi dont l'écart de prix est pris en charge. */
function SolveSheet({ ride: r, open, onClose }: { ride: RideView; open: boolean; onClose: () => void }) {
  const { data } = useData('ops.candidates', open ? { id: r.id } : null);
  const [extra, setExtra] = useState('');
  const assign = async (id: string, name: string) => {
    if (
      !(await confirm({
        title: `Confier la course à ${name} ?`,
        text: 'Confirmez seulement si vous avez son accord au téléphone. Aucune course n’est imposée à un chauffeur.',
        yes: 'J’ai son accord',
      }))
    )
      return;
    await call('ops.assign', { id: r.id, driverId: id, agreed: true });
    toast('Le client est prévenu.');
    onClose();
  };
  const cents = Math.round(Number(extra.replace(',', '.') || 0) * 100);
  return (
    <Sheet open={open} onClose={onClose} title="Trouver une solution">
      <div class="ligne-suite">
        {data?.map((c) => (
          <div key={c.id} class="ligne">
            <span class="plein">
              <span class="fort" style={{ display: 'block' }}>
                {c.name}
              </span>
              <span class="petit doux">
                {c.free ? `Libre, à ${c.approachKm}\u00a0km du départ` : 'Occupé ou hors horaires'} · {phone(c.phone)}
              </span>
            </span>
            <Button small kind="calme" onClick={() => assign(c.id, c.name)}>
              Confier
            </Button>
          </div>
        ))}
        {data && !data.length && <p class="vide">Aucun chauffeur accepté.</p>}
      </div>
      <div class="section pile pile-4">
        <Button
          kind="calme"
          icon="swap"
          onClick={async () => {
            await call('ops.retry', { id: r.id });
            onClose();
          }}
        >
          Relancer la recherche
        </Button>
        <Field label="Écart payé pour un taxi, €" value={extra} onInput={setExtra} inputMode="decimal" placeholder="0 à 20" />
        <Button
          kind="calme"
          disabled={!Number.isFinite(cents) || cents < 0 || cents > 2_000}
          onClick={async () => {
            await call('ops.taxi', { id: r.id, extra: cents });
            toast('Le client est prévenu qu’un taxi le prend en charge.');
            onClose();
          }}
        >
          Un taxi est commandé
        </Button>
      </div>
    </Sheet>
  );
}

function Company({ company: c }: { company: Home['companies'][number] }) {
  const answer = (accept: boolean) => call('ops.company', { id: c.id, accept });
  return (
    <Group title="Entreprise à valider">
      <p class="fort">{c.name}</p>
      <p class="petit doux">SIREN {c.siren}</p>
      <div class="paire" style={{ marginTop: 10 }}>
        <Button small onClick={() => answer(true)}>
          Accepter
        </Button>
        <Button small kind="calme" onClick={() => answer(false)}>
          Refuser
        </Button>
      </div>
    </Group>
  );
}

function Ticket({ ticket: t }: { ticket: Home['tickets'][number] }) {
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState('');
  return (
    <>
      <Row icon="message" title={t.subject} text={t.message} onClick={() => setOpen(true)} />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={t.subject}
        footer={
          <Button
            disabled={!answer.trim()}
            onClick={async () => {
              await call('ops.ticket', { id: t.id, answer });
              setOpen(false);
            }}
          >
            Répondre et clore
          </Button>
        }
      >
        <div class="pile pile-5">
          <p>{t.message}</p>
          <Field label="Réponse" lines value={answer} onInput={setAnswer} maxLength={1000} />
        </div>
      </Sheet>
    </>
  );
}

function Partners({ list }: { list: Home['partners'] }) {
  const [edit, setEdit] = useState<Home['partners'][number] | 'new' | null>(null);
  return (
    <Group title="Commerces partenaires">
      {list.map((p) => (
        <Row
          key={p.id}
          icon="shop"
          title={`${p.name}${p.fictional ? ' (fictif)' : ''}`}
          text={`${p.text}${p.active ? '' : ', en pause'}`}
          onClick={() => setEdit(p)}
        />
      ))}
      <Row icon="plus" title="Ajouter un commerce" end={null} onClick={() => setEdit('new')} />
      <PartnerSheet partner={edit === 'new' ? null : edit} open={!!edit} onClose={() => setEdit(null)} />
    </Group>
  );
}

function Flags({ flags }: { flags: Home['flags'] }) {
  const set = (patch: Partial<Home['flags']>) => call('ops.flags', { ...flags, ...patch });
  return (
    <Group title="Fonctions ouvertes">
      <Switch label="Fidélité" on={flags.loyalty} onChange={(loyalty) => set({ loyalty })} />
      <Switch label="Avantages des commerces" on={flags.offers} onChange={(offers) => set({ offers })} />
      <Switch label="Lieux à voir" on={flags.sights} onChange={(sights) => set({ sights })} />
    </Group>
  );
}

const TABLES = [
  ['rides', 'Courses'],
  ['ledger', 'Écritures'],
  ['proposals', 'Attributions'],
  ['invoices', 'Factures'],
  ['audit', 'Journal'],
] as const;
function Exports() {
  const save = async (table: (typeof TABLES)[number][0]) => {
    const rows = await call('ops.export', { table });
    if (!rows.length) return toast('Cette table est vide.');
    const head = Object.keys(rows[0]).filter((k) => !['token', 'line'].includes(k));
    const text = (v: unknown) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v);
    saveFile(`robert-${table}.csv`, 'text/csv', csv([head, ...rows.map((r) => head.map((k) => text(r[k])))]));
  };
  return (
    <Group title="Exporter en CSV">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {TABLES.map(([t, label]) => (
          <Button key={t} small kind="calme" onClick={() => save(t)}>
            {label}
          </Button>
        ))}
      </div>
      <div style={{ marginTop: 14 }}>
        <Notice>
          <span class="petit">Ces fichiers contiennent des données personnelles. Chaque export est inscrit au journal.</span>
        </Notice>
      </div>
    </Group>
  );
}
