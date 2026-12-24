import type { Output } from '../../../core/api/index.ts';
import { PARAMS } from '../../../core/domain/params.ts';
import { CARE, EARN, type RewardId } from '../../../core/rewards/rules.ts';
import { role, say, show } from '../state/app.ts';
import { act, useDesk } from '../state/desk.ts';
import { Act, Dock } from '../ui/dock.tsx';
import { Figures } from '../ui/figures.tsx';
import { CLASS, comma, LEVEL, POINT, percent } from '../ui/names.ts';
import { Head } from '../ui/parts.tsx';
import { Meter, Part, Row } from '../ui/plots.tsx';
import { dayMonth, euros, plural } from '../ui/words.ts';

type Wallet = Output<'points.wallet'>;
const TIER = { orange: 'Orange', magenta: 'Magenta', cyan: 'Cyan' } as const;
const PERK = {
  orange: 'Vous gagnez des points à chaque trajet.',
  magenta: 'Vous réservez jusqu’à 60 jours à l’avance.',
  cyan: 'Vos avantages coûtent un quart de points en moins.',
} as const;
/** Un mouvement par course, avec le détail de ses points : cinq lignes éparses n'expliquent rien. */
function moves(list: Wallet['history']) {
  const out: { id: string; what: string; at: string; points: number; why: string[] }[] = [];
  const rides = new Map<string, (typeof out)[number]>();
  for (const h of list) {
    const what = POINT[h.kind as keyof typeof POINT] ?? h.kind;
    const ride = h.rideId && h.kind !== 'mission' ? h.rideId : null;
    let line = ride ? rides.get(ride) : undefined;
    if (!line) {
      line = { id: h.id, what: ride ? 'Course' : what, at: h.at, points: 0, why: [] };
      out.push(line);
      if (ride) rides.set(ride, line);
    }
    line.points += h.points;
    if (ride) line.why.push(`${what.toLowerCase()} ${h.points}`);
  }
  return out;
}

function Offer({ r, w }: { r: Wallet['rewards'][number]; w: Wallet }) {
  const missing = r.points - w.points;
  const why = {
    ready: null,
    points: `Encore ${plural(missing, 'point', 'points')}`,
    level: `À partir du niveau ${r.green ? LEVEL[r.green] : r.drive ? CLASS[r.drive] : ''}`,
    partner: 'Aucun partenaire signé pour l’instant',
    fund: 'La cagnotte se remplit : disponible bientôt',
  }[r.state];
  return (
    <li>
      <div class="rang">
        <span class="quoi">
          {r.label}
          <small>{r.what}</small>
          {why && <small class="fort-discret">{why}</small>}
        </span>
        <b>{r.points} pts</b>
      </div>
      {r.state === 'ready' && (
        <Act
          tone={w.side === 'client' ? 'chaud' : 'froid'}
          onClick={async () => {
            if (await act('points.redeem', { side: w.side, id: r.id as RewardId }))
              say(
                r.id === 'commission'
                  ? `${euros(r.cap)} ajoutés à vos revenus.`
                  : 'Avantage obtenu. Il vous attend dans vos avantages.',
              );
          }}
        >
          Échanger {r.points} points
        </Act>
      )}
      {r.state === 'points' && (
        <span class="piste mince">
          <i style={{ width: `${Math.round((100 * w.points) / r.points)}%` }} />
        </span>
      )}
    </li>
  );
}

export function RewardsSheet() {
  const side = role.value;
  const { data: w, error } = useDesk('points.wallet', { side });
  const tone = side === 'client' ? 'chaud' : 'froid';
  if (!w)
    return (
      <Dock tone={tone} lit={0.2} label="Rewards" tall>
        <Head title="Rewards" onClose={() => show(null)} />
        <p class="doux" role="status">
          {error ?? 'Lecture de vos points…'}
        </p>
      </Dock>
    );
  const next = w.level.next;
  const live = w.vouchers.filter((v) => v.status === 'active');
  return (
    <Dock tone={tone} lit={next ? w.overYear / (w.overYear + next.missing) : 1} label="Rewards" tall>
      <Head title="Rewards" onClose={() => show(null)} />
      <div class="mesure">
        <Figures value={String(w.points)} height={66} tone={tone} label={`${w.points} points`} />
        <span>
          points
          <br />
          niveau {TIER[w.level.id]}
        </span>
      </div>
      <p>
        {PERK[w.level.id]}
        {next ? ` Encore ${plural(next.missing, 'point gagné', 'points gagnés')} pour le niveau ${TIER[next.id]}.` : ''}
      </p>
      {live.length > 0 && (
        <Part title="Vos avantages en attente">
          <div class="rangs">
            {live.map((v) => (
              <Row
                key={v.id}
                mark="ok"
                what={v.label}
                note={
                  v.code
                    ? `Code ${v.code}, jusqu’au ${dayMonth(v.expiresAt)}`
                    : `S’applique tout seul, jusqu’au ${dayMonth(v.expiresAt)}`
                }
              />
            ))}
          </div>
        </Part>
      )}
      <Part title="Missions du mois">
        {w.missions.map((m) => (
          <Meter
            key={m.id}
            tone={tone}
            part={m.done / m.target}
            label={m.serves}
            value={m.paid ? 'Versée' : `+${m.points}`}
            note={m.paid ? undefined : `${m.done} sur ${m.target}`}
          />
        ))}
      </Part>
      <Part title="Échanger">
        <ul class="echanges">
          {w.rewards.map((r) => (
            <Offer key={r.id} r={r} w={w} />
          ))}
        </ul>
      </Part>
      <Part title="Derniers mouvements">
        <div class="rangs">
          {moves(w.history)
            .slice(0, 8)
            .map((m) => (
              <Row
                key={m.id}
                what={`${m.what}, ${dayMonth(m.at)}`}
                note={m.why.length ? m.why.join(', ') : undefined}
                value={m.points > 0 ? `+${m.points}` : `−${-m.points}`}
              />
            ))}
        </div>
      </Part>
      <button type="button" class="calme" onClick={() => show({ name: 'method', of: 'rewards' })}>
        Qui paie, et comment on gagne
      </button>
    </Dock>
  );
}

export function RewardsMethod() {
  const side = role.value;
  const { data: w } = useDesk('points.wallet', { side });
  const tone = side === 'client' ? 'chaud' : 'froid';
  return (
    <Dock tone={tone} lit={0.5} label="Règles" tall>
      <Head title="Qui paie, et comment on gagne" onClose={() => show({ name: 'rewards' })} />
      <Part title="Gagner des points">
        <div class="rangs">
          <Row what="Chaque kilomètre avec client" value={`+${EARN.perKm}`} />
          <Row what="Sans émission à l’échappement" note="Par kilomètre" value={`+${EARN.zeroKm}`} />
          <Row what={`Sous ${EARN.lowGrams} g de CO2e au kilomètre`} note="Par kilomètre" value={`+${comma(EARN.lowKm)}`} />
          <Row what="Retour partagé" note="Par kilomètre" value={`+${comma(EARN.sharedKm)}`} />
          {side === 'driver' && (
            <Row
              what="Conduite prouvée"
              note="Par kilomètre, selon la classe : Advanced, Expert, Elite"
              value={`+${comma(EARN.drive.advanced)} à ${comma(EARN.drive.elite)}`}
            />
          )}
          {side === 'driver' ? (
            <Row
              what="Arrivée à l’heure annoncée"
              note={`${CARE.lateMin} minutes de marge, vérifiées par la carte`}
              value={`+${EARN.onTime}`}
            />
          ) : (
            <Row what="Prêt quand la voiture est là" note={`À bord dans les ${CARE.readyMin} minutes`} value={`+${EARN.ready}`} />
          )}
          <Row
            what={side === 'driver' ? 'Explication donnée à une vérification' : 'Réponse à une vérification du trajet'}
            note="Rassurante ou inquiète, la réponse vaut autant"
            value={`+${EARN.answered}`}
          />
          <Row
            what="Porte refermée et confirmée"
            note={side === 'driver' ? 'Vous attendez, votre passager confirme' : 'Votre chauffeur attend, vous confirmez'}
            value={`+${EARN.home}`}
          />
        </div>
        <p class="doux">
          Au plus {EARN.maxPerRide} points par course. Un point expire après {EARN.months} mois.
        </p>
      </Part>
      <Part title="Ce qu’un point n’est pas">
        <p>
          Ce n’est pas de l’argent. Il ne s’achète pas, ne se vend pas et ne se rembourse pas. Il donne droit à un avantage, rien
          d’autre.
        </p>
      </Part>
      <Part title="La cagnotte">
        <p>
          À chaque course, {percent(PARAMS.loyalty.fundShare)} de ce que la plateforme garde rejoignent une cagnotte commune. Un
          avantage n’est remis que si elle le couvre déjà, en plus de tout ce qui a été promis.
        </p>
        {w && (
          <div class="rangs">
            <Row what="Versé par les courses" value={euros(w.fund.fed)} />
            <Row what="Déjà utilisé" value={euros(w.fund.spent)} />
            <Row what="Promis, pas encore utilisé" value={euros(w.fund.promised)} />
            <Row what="Disponible" value={euros(w.fund.total - w.fund.promised)} />
          </div>
        )}
      </Part>
    </Dock>
  );
}
