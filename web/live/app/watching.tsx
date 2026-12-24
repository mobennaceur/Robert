import type { RideView } from '../../../core/live/protocol.ts';
import { REASONS } from '../../../core/safe/watch.ts';
import { city, role, send, show } from '../state/app.ts';
import { guard, sharing } from '../state/near.ts';
import { speed } from '../state/recorder.ts';
import { Act, Dock } from '../ui/dock.tsx';
import { ASKED, NOTICED, WHY } from '../ui/names.ts';
import { secondsTo, useNow } from '../ui/parts.tsx';
import { Thread } from '../ui/thread.tsx';
import { kilometers } from '../ui/words.ts';

/** Fil du trajet, vitesse et proches qui suivent : la veille se voit, même quand tout va bien. */
export function Watching({ r }: { r: RideView }) {
  const { offM, extraM } = r.safe;
  const off = offM > 150 || extraM >= 300;
  const g = city.value ? city.value.gauge.value : speed.value;
  const s = sharing.value;
  const names = s?.followers.map((f) => f.name) ?? [];
  return (
    <div class="veille">
      <Thread
        part={(r.car?.meters ?? 0) / Math.max(1, (r.guide ?? r.route).meters)}
        offM={offM}
        extraM={extraM}
        tone={off ? 'alerte' : 'union'}
      />
      <p>
        {off ? `${kilometers(extraM)} de plus que le trajet prévu. Le prix ne change pas.` : 'Sur le trajet prévu.'}{' '}
        {g && (
          <span class={g.limit?.sure === 'documented' && g.kmh > g.limit.kmh + 5 ? 'alerte' : 'doux'}>
            {g.kmh} km/h{g.limit ? `, limite ${g.limit.kmh}${g.limit.sure === 'assumed' ? ' supposée' : ''}` : ''}.
          </span>
        )}{' '}
        {r.car?.by === 'client' && (
          <span class="vif">
            {role.value === 'client'
              ? `Le téléphone de ${r.other.name} ne répond plus : le vôtre donne la position de la voiture.`
              : `Votre position vient du téléphone de ${r.other.name}.`}
          </span>
        )}{' '}
        {names.length > 0 && (
          <span class="doux">
            {names.join(' et ')} {names.length > 1 ? 'suivent' : 'suit'}.
          </span>
        )}
      </p>
    </div>
  );
}

/** Une question, jamais une accusation. Le passager confirme ou s'inquiète, le chauffeur explique. */
export function CheckDock({ r }: { r: RideView }) {
  const now = useNow();
  const c = r.safe.check;
  if (!c) return null;
  if (role.value === 'driver')
    return (
      <Dock tone="froid" lit={0.5} label="Question sur le trajet">
        <div>
          <h1>{ASKED[c.kind]}</h1>
          <p class="doux">{r.other.name} reçoit votre réponse. Elle évite une inquiétude inutile.</p>
        </div>
        <div class="lieux motifs">
          {REASONS.map((why) => (
            <button key={why} type="button" class="lieu" onClick={() => send({ kind: 'explain', check: c.id, why })}>
              {WHY[why]}
            </button>
          ))}
        </div>
      </Dock>
    );
  const left = c.until ? secondsTo(c.until, now) : null;
  const followers = sharing.value?.followers.map((f) => f.name) ?? [];
  const watcher = followers[0] ?? guard().relatives[0]?.name;
  if (c.stage === 'worried')
    return (
      <Dock tone="alerte" lit={1} label="Vous êtes inquiet">
        <div>
          <h1>{r.other.name} ne voit rien de votre réponse</h1>
          <p>
            {followers.length
              ? `${followers.join(' et ')} ${followers.length > 1 ? 'suivent' : 'suit'} votre trajet et ${followers.length > 1 ? 'voient' : 'voit'} que ça ne va pas.`
              : 'Personne ne suit encore ce trajet : demandez de l’aide, ou partagez-le.'}
          </p>
        </div>
        <Act tone="alerte" onClick={() => show({ name: 'sos' })}>
          Demander de l’aide
        </Act>
        <div class="actions">
          <button type="button" class="calme" onClick={() => show({ name: 'share' })}>
            Partager
          </button>
          <button type="button" class="calme" onClick={() => send({ kind: 'answer', check: c.id, says: 'fine' })}>
            Finalement, tout va bien
          </button>
        </div>
      </Dock>
    );
  return (
    <Dock tone="alerte" lit={left === null ? 1 : left / 75} label="Vérification du trajet">
      <div>
        <h1>{NOTICED[c.kind](c.minutes, kilometers(c.extraM))}. Tout va bien ?</h1>
        <p>
          {c.driver ? (
            <>
              {r.other.name} répond : <b>{WHY[c.driver].toLowerCase()}</b>.
            </>
          ) : (
            `${r.other.name} n’a pas encore donné d’explication.`
          )}{' '}
          <span class="doux">
            {c.stage === 'silent'
              ? `Sans réponse de votre part, le lien de suivi le dit à ${watcher ?? 'vos proches'}.`
              : c.stage === 'again'
                ? `Deuxième question. Dans ${left} s, le lien de suivi le dira à ${watcher ?? 'vos proches'}.`
                : `Sans réponse dans ${left} s, la question revient.`}
          </span>
        </p>
      </div>
      <Act tone="union" onClick={() => send({ kind: 'answer', check: c.id, says: 'fine' })}>
        Tout va bien
      </Act>
      <button type="button" class="calme centre" onClick={() => send({ kind: 'answer', check: c.id, says: 'worried' })}>
        Ça ne va pas
      </button>
    </Dock>
  );
}
