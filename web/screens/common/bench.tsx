import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import type { RideView } from '../../../core/api/lib.ts';
import { isOpen } from '../../../core/domain/ride.ts';
import { NAME } from '../../design/brand.tsx';
import { Button, confirm, Loading, Notice, Row, run, toast } from '../../design/ui.tsx';
import { place, when } from '../../format.ts';
import {
  accountId,
  clockOffset,
  enter,
  known,
  leave,
  listKnown,
  localPlatform,
  mode,
  now,
  refresh,
  setClockOffset,
  version,
} from '../../platform/session.ts';
import { STATUS } from './ride-parts.tsx';
import { Portrait, Screen } from './screen.tsx';

const actions = () => import('./bench-actions.ts');
/** Voiture en mouvement. Elle continue d'avancer quand on quitte l'écran, pour regarder la carte. */
const moving = signal<{ rideId: string; stop: () => void } | null>(null);

/**
 * Banc d'essai : changer de rôle, faire répondre des confrères fictifs, avancer l'horloge, déplacer la voiture.
 * Toutes ces actions passent par les opérations normales.
 */
export function Bench() {
  const [rides, setRides] = useState<RideView[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (mode.value !== 'local') return;
    listKnown();
    const { platform } = localPlatform();
    platform.run('ops.overview', {}, { accountId: 'operator' }).then((d) => {
      setRides([...d.stuck, ...d.upcoming].filter((r) => isOpen(r.status)));
    });
  }, [version.value]);
  if (mode.value !== 'local')
    return (
      <Screen cap="Essai" parent="compte" right={<span />} title="Mode autonome seulement">
        <p class="vide">Le banc d’essai n’existe pas sur un serveur : les données y sont réelles.</p>
      </Screen>
    );
  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    await run(work);
    setBusy(false);
    refresh();
  };
  const demo = async () => {
    setBusy(true);
    await run(async () => {
      const { prepareDemo } = await actions();
      const roles = await prepareDemo(() => undefined);
      await enter(roles[0].id, 'client', { to: 'trajets' });
      toast('Le parcours fictif est prêt.');
    });
    setBusy(false);
  };
  return (
    <Screen
      cap="Essai"
      parent="compte"
      right={<span />}
      title="Banc d’essai"
      sub="Pour essayer seul les deux côtés d’une course. Rien de ce qui est créé ici n’entre dans les mesures du test terrain."
    >
      <div class="section">
        <span class="repere">Rôles</span>
        <div class="ligne-suite">
          {known.value.map((k) => (
            <button
              key={k.id}
              type="button"
              class="ligne"
              onClick={() =>
                run(async () => {
                  const driver = k.roles.includes('driver');
                  await enter(k.id, driver ? 'driver' : 'client', { to: driver ? 'agenda' : 'trajets' });
                })
              }
            >
              <Portrait name={k.name} small warm={!k.roles.includes('driver')} />
              <span class="plein">
                <span class="fort" style={{ display: 'block', fontSize: '1.03rem' }}>
                  {k.name}
                </span>
                <span class="petit doux">
                  {k.roles.includes('driver') ? 'Chauffeur' : k.company ? 'Entreprise' : 'Client'}
                  {k.fictional ? ', fictif' : ''}
                </span>
              </span>
              {k.id === accountId.value && <span class="petit cyan">Actuel</span>}
            </button>
          ))}
        </div>
        <Row icon="gear" title="Pilotage" text={`Le rôle de l’équipe ${NAME}`} href="#/pilotage" />
      </div>

      <div class="section">
        <span class="repere">Courses en cours</span>
        {!rides ? (
          <Loading />
        ) : rides.length ? (
          rides.map((r) => <LiveRide key={r.id} ride={r} busy={busy} act={act} />)
        ) : (
          <p class="doux">Aucune. Réservez un trajet depuis l’espace client.</p>
        )}
      </div>

      <div class="section">
        <span class="repere">Horloge</span>
        <p class="doux">
          Il est {when(now()).toLowerCase()} dans l’essai{clockOffset.value ? '' : ', comme dans la réalité'}.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {[
            [15, '+15 min'],
            [60, '+1 h'],
            [180, '+3 h'],
            [1440, '+1 jour'],
          ].map(([m, label]) => (
            <Button key={label} small kind="calme" onClick={() => setClockOffset(clockOffset.value + Number(m))}>
              {label}
            </Button>
          ))}
          {clockOffset.value !== 0 && (
            <Button small onClick={() => setClockOffset(0)}>
              Heure réelle
            </Button>
          )}
        </div>
      </div>

      <div class="section">
        <span class="repere">Ajouter</span>
        <Row
          icon="user"
          title="Un chauffeur fictif"
          text="Dossier accepté, prêt à répondre"
          end={null}
          onClick={() => act(async () => toast(`${(await (await actions()).addPeer()).name} a rejoint le réseau.`))}
        />
        <Row
          icon="work"
          title="Une entreprise fictive"
          text="Hôtel des Rives, compte validé"
          end={null}
          onClick={() =>
            act(async () => {
              await (await actions()).addCompany();
              toast('L’hôtel fictif peut réserver.');
            })
          }
        />
        {!!rides?.length && (
          <Row
            icon="shop"
            title="Un commerce fictif à l’arrivée"
            text={`Destination : ${place(rides[0].to.label)}`}
            end={null}
            onClick={() =>
              act(async () => {
                const { pin } = await (await actions()).addShop(rides[0].to);
                toast(`Le Comptoir des Essais est ouvert. Son code personnel : ${pin}`);
              })
            }
          />
        )}
        <Row
          icon="flask"
          title="Le parcours complet"
          text="Dix courses passées, une à venir, une demande en attente"
          end={busy ? '…' : null}
          onClick={demo}
        />
      </div>

      <div class="section">
        <Notice icon="alert">
          <span class="petit">
            Tout effacer retire aussi les comptes réels de ce téléphone. Faites d’abord une sauvegarde si vous en avez besoin.
          </span>
        </Notice>
        <Button
          kind="retire"
          onClick={async () => {
            if (
              !(await confirm({
                title: 'Tout effacer ?',
                text: 'Comptes, courses et factures de ce téléphone disparaissent. L’application repart de zéro.',
                yes: 'Tout effacer',
              }))
            )
              return;
            await localPlatform().erase();
            setClockOffset(0);
            leave();
            location.hash = '#/';
            location.reload();
          }}
        >
          Tout effacer
        </Button>
      </div>
    </Screen>
  );
}

const NEXT: Partial<Record<RideView['status'], string>> = {
  confirmed: 'Le chauffeur part',
  approaching: 'Le chauffeur arrive',
  arrived: 'Le client monte',
  onboard: 'La course se termine',
};

function LiveRide({ ride: r, busy, act }: { ride: RideView; busy: boolean; act: (w: () => Promise<unknown>) => Promise<void> }) {
  const s = STATUS[r.status];
  const running = moving.value?.rideId === r.id;
  const later = Date.parse(r.pickupAt) - Date.parse(now()) > 30 * 60_000;
  return (
    <div class="bloc" style={{ marginBottom: 12 }}>
      <div class="rang entre">
        <b class="fort">{place(r.to.label)}</b>
        <span class={`petit ${s.tone}`}>{s.text}</span>
      </div>
      <p class="petit doux" style={{ marginTop: 4 }}>
        {r.passenger.name}, {when(r.pickupAt).toLowerCase()}
        {r.driver ? `, avec ${r.driver.name}` : r.asked ? `, demandé à ${r.asked.name}` : ''}
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {r.status === 'confirmed' && later && (
          <Button
            small
            disabled={busy}
            onClick={() =>
              setClockOffset(clockOffset.value + Math.round((Date.parse(r.pickupAt) - Date.parse(now())) / 60_000) - 20)
            }
          >
            Aller 20 min avant le départ
          </Button>
        )}
        {r.asked && !known.value.find((k) => k.id === r.asked?.id)?.fictional && (
          <span class="petit doux">Répondez depuis l’espace chauffeur.</span>
        )}
        {r.asked && known.value.find((k) => k.id === r.asked?.id)?.fictional && (
          <>
            <Button small disabled={busy} onClick={() => act(async () => (await actions()).answerPeers(true, r.id))}>
              {r.asked.name.split(' ')[0]} accepte
            </Button>
            <Button
              small
              kind="calme"
              disabled={busy}
              onClick={() => act(async () => (await actions()).answerPeers(false, r.id))}
            >
              {r.asked.name.split(' ')[0]} refuse
            </Button>
          </>
        )}
        {NEXT[r.status] && !(r.status === 'confirmed' && later) && (
          <Button
            small
            disabled={busy}
            onClick={() =>
              act(async () => {
                moving.value?.stop();
                moving.value = null;
                const to = await (await actions()).advancePeer(r.id);
                if (to === 'approaching' || to === 'onboard')
                  moving.value = { rideId: r.id, stop: (await actions()).drive(r.id) };
              })
            }
          >
            {NEXT[r.status]}
          </Button>
        )}
        {running && (
          <span class="petit cyan" style={{ alignSelf: 'center' }}>
            La voiture avance
          </span>
        )}
      </div>
    </div>
  );
}
