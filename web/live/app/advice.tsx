import { REST, rest } from '../../../core/life/rest.ts';
import type { AdviceView, DriverView } from '../../../core/live/protocol.ts';
import { clock, lasting, minutes, plural, round } from '../ui/words.ts';

/** Conseil de position, avec ses raisons. Le même sur la carte et dans le quotidien du chauffeur. */
export function Advice({ a, d }: { a: AdviceView; d: DriverView }) {
  const { best, stay } = a;
  const why = [
    best.happening ? `${best.happening.name}, jusqu’à ${clock(best.happening.to)}` : null,
    best.looks ? plural(best.looks, 'recherche en une demi-heure', 'recherches en une demi-heure') : null,
    best.free ? `${plural(best.free, 'chauffeur libre', 'chauffeurs libres')} sur place` : 'aucun chauffeur libre sur place',
  ].filter(Boolean);
  if (d.going)
    return (
      <div>
        <h2>{d.going.arrived ? `Vous êtes au secteur ${d.going.name}` : `En route vers le secteur ${d.going.name}`}</h2>
        <p class="doux">L’attente annoncée sera comparée à celle que vous aurez. Attendez hors de la rue, dans un parking.</p>
      </div>
    );
  if (!a.move)
    return (
      <div>
        <h2>Restez où vous êtes</h2>
        <p class="doux">
          Environ {round(stay.perHour)} l’heure ici. Le meilleur secteur voisin ne rapporterait pas assez pour payer le trajet à
          vide.
        </p>
      </div>
    );
  return (
    <div class="conseil-lieu">
      <h2>
        {best.name}, à {minutes(best.goMin)} : <span class="vif">+{round(a.gain)} l’heure</span>
      </h2>
      <p class="doux">
        {why.join(', ')}. Attente estimée {minutes(best.waitMin)}, contre {minutes(stay.waitMin)} ici.
        {best.sure === 'medium' ? ' Estimation fragile : peu d’observations.' : ''}
        {a.record
          ? ` Vos ${plural(a.record.followed, 'dernier conseil suivi annonçait', 'derniers conseils suivis annonçaient')} ${minutes(a.record.promised)} d’attente, vous en avez eu ${minutes(a.record.found)}.`
          : ''}
      </p>
    </div>
  );
}
export function Fatigue({ d }: { d: DriverView }) {
  const r = rest(d.day.streakS, d.day.onlineS);
  if (r.state === 'fine') return null;
  return (
    <p class="alerte" role="status">
      {r.state === 'long'
        ? `Vous êtes en service depuis ${lasting(r.dayMin * 60)} aujourd’hui. Le meilleur conseil est de rentrer.`
        : r.state === 'due'
          ? `Deux heures sans pause. ${REST.pauseMin} minutes suffisent à retrouver votre attention.`
          : `Pause conseillée dans ${minutes(REST.dueMin - r.streakMin)}.`}
    </p>
  );
}
