import type { Snapshot } from '../../../core/safe/share.ts';
import { Dock } from '../ui/dock.tsx';
import { Figures } from '../ui/figures.tsx';
import { NOTICED, WHY } from '../ui/names.ts';
import { Thread } from '../ui/thread.tsx';
import { clock, kilometers, of } from '../ui/words.ts';

/** Ce que voit un proche qui suit une course. La même vue sert à la page du lien et à l'aperçu montré à la personne. */
const title = (s: Snapshot): string => {
  if (s.over) return s.over.state === 'done' ? `${s.who} est à destination` : `La course ${of(s.who)} est annulée`;
  if (s.role === 'driver') return s.state === 'onboard' ? `${s.who} conduit un client` : `${s.who} va chercher un client`;
  return {
    approach: `${s.who} attend sa voiture`,
    arrived: `La voiture ${of(s.who)} est là`,
    onboard: `${s.who} est en route vers ${s.to}`,
    door: `${s.who} est devant sa porte`,
    done: `${s.who} est à destination`,
    cancelled: `La course ${of(s.who)} est annulée`,
  }[s.state];
};

export function RelativePanel({
  s,
  late,
  seen,
  onSeen,
  preview,
}: {
  s: Snapshot;
  /** Secondes écoulées depuis la dernière nouvelle reçue. */
  late: number;
  seen: boolean;
  onSeen?: () => void;
  preview?: boolean;
}) {
  const age = Math.round(late + (s.car?.ageS ?? 0));
  const check = s.check;
  const body = (
    <>
      <h1>{s.alarm ? `${s.who} demande de l’aide` : title(s)}</h1>
      {s.alarm && (
        <>
          <p>
            {s.alarm.level === 'danger' ? 'Alerte de danger' : 'Inquiétude signalée'} à {clock(s.alarm.at)}.
            {s.alarm.duress ? ' L’alerte a été levée sous la contrainte : elle reste vraie.' : ''} Appelez {s.who} tout de suite.
            Sans réponse, faites le <b>17</b> ou le <b>112</b> et donnez la plaque et la position ci-dessous.
          </p>
          {s.realm !== 'real' && <p class="alerte">Ceci est un essai : n’appelez pas les secours.</p>}
          {onSeen && (
            <button type="button" class="agir alerte" onClick={onSeen} aria-disabled={seen}>
              {seen ? `${s.who} sait que vous avez vu` : `J’ai vu, j’appelle ${s.who}`}
            </button>
          )}
        </>
      )}
      {!s.over && !s.alarm && (
        <div class="mesure">
          <Figures value={clock(s.end)} height={50} tone="union" label={`Arrivée à ${clock(s.end)}`} />
          <span>
            arrivée
            <br />
            {s.to}
          </span>
        </div>
      )}
      {s.state === 'onboard' && !s.over && (
        <div class="suivi">
          <Thread part={progress(s)} extraM={s.extraM} offM={s.guide ? 400 : 0} tone={check || s.alarm ? 'alerte' : 'union'} />
          <p class="doux">
            {s.guide || s.extraM >= 300
              ? `Le trajet a changé : ${kilometers(Math.max(100, s.extraM))} de plus que prévu.`
              : 'La voiture suit le trajet prévu.'}
          </p>
        </div>
      )}
      {check && !s.alarm && (
        <p class="alerte" role="status">
          {NOTICED[check.kind](check.minutes, kilometers(s.extraM))}.
          {check.driver ? ` Le chauffeur répond : ${WHY[check.driver].toLowerCase()}.` : ''}{' '}
          {check.stage === 'silent'
            ? `${s.who} n’a pas répondu à deux questions. Appelez.`
            : check.stage === 'worried'
              ? `${s.who} dit que ça ne va pas. Appelez.`
              : `${s.who} n’a pas encore répondu.`}
        </p>
      )}
      <p>
        {s.role === 'client' ? (
          <>
            Conduite par {s.driver}, {s.model},{' '}
          </>
        ) : (
          <>{s.model}, </>
        )}
        <b class="plaque-mot">{s.plate}</b>.{' '}
        {!s.over &&
          (age > 20
            ? `Position reçue il y a ${age} secondes.`
            : s.car?.by === 'client'
              ? `Position en direct, donnée par le téléphone ${s.role === 'client' ? of(s.who) : 'du passager'}.`
              : 'Position en direct.')}
      </p>
    </>
  );
  return preview ? (
    <div class="apercu">{body}</div>
  ) : (
    <Dock tone={s.alarm ? 'alerte' : 'union'} lit={s.over ? 1 : 0.6} label="Suivi du trajet">
      {body}
    </Dock>
  );
}
const progress = (s: Snapshot) => Math.min(0.97, s.car ? s.car.meters / Math.max(1, planned(s)) : 0);
/** Longueur du trajet prévu, mesurée sur son tracé. */
export function planned(s: Snapshot): number {
  let m = 0;
  for (let i = 1; i < s.plan.length; i++)
    m += Math.hypot((s.plan[i][0] - s.plan[i - 1][0]) * 73_200, (s.plan[i][1] - s.plan[i - 1][1]) * 111_320);
  return m;
}
