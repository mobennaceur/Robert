import { PARAMS } from '../../../core/domain/params.ts';
import { NAME } from '../../design/brand.tsx';
import { Gauge } from '../../design/ribbon.tsx';
import { Button, confirm, Loading, Notice, toast } from '../../design/ui.tsx';
import { euros, gco2, km, plainDate, plural } from '../../format.ts';
import { call, me, useData } from '../../platform/session.ts';
import { Screen } from '../common/screen.tsx';

const LEVEL = {
  orange: { name: 'Orange', gives: '' },
  magenta: { name: 'Magenta', gives: 'qui ouvre la réservation 60 jours à l’avance' },
  cyan: { name: 'Cyan', gives: 'qui réduit le prix des bons de 25 %' },
} as const;
const MISSION = {
  electric: {
    name: 'Deux trajets en électrique',
    text: 'Le réseau doit atteindre 20 % de véhicules à faibles émissions en 2027.',
  },
  early: { name: 'Un trajet réservé 2 jours avant', text: 'Votre chauffeur organise mieux sa journée.' },
  offpeak: { name: 'Un départ entre 10 h et 16 h', text: 'Les heures creuses sont celles où les chauffeurs attendent.' },
} as const;
const SERVICE = {
  waiting: { name: 'Attente offerte', text: (cap: number) => `Jusqu’à ${euros(cap, { round: true })} d’attente au départ` },
  cancellation: {
    name: 'Annulation tardive couverte',
    text: (cap: number) => `Jusqu’à ${euros(cap, { round: true })} de frais pris en charge`,
  },
} as const;
const GAIN: Record<string, string> = { ride: 'Trajet', mission: 'Mission', voucher: 'Bon obtenu' };

export function Advantages() {
  const { data: d } = useData('loyalty');
  if (me.value?.client?.kind === 'company')
    return (
      <Screen cap="Avantages" title="Réservé aux particuliers">
        <p class="vide">
          Les kilomètres reviennent aux passagers qui voyagent pour eux-mêmes. Votre entreprise bénéficie d’un relevé mensuel et
          du même prix ferme.
        </p>
      </Screen>
    );
  if (!d)
    return (
      <Screen cap="Avantages">
        <Loading />
      </Screen>
    );
  if (!d.enabled)
    return (
      <Screen cap="Avantages" title="Programme suspendu">
        <p class="vide">Vos kilomètres sont conservés. Le programme reprendra dans une prochaine version.</p>
      </Screen>
    );
  const level = LEVEL[d.level.id];
  const next = d.level.next;
  const buy = async (kind: 'waiting' | 'cancellation', cost: number) => {
    const s = SERVICE[kind];
    if (
      !(await confirm({
        title: s.name,
        text: `${cost}\u00a0km seront retirés de votre compteur. Le bon est valable 6 mois et s’applique tout seul.`,
        yes: `Échanger ${cost}\u00a0km`,
      }))
    )
      return;
    await call('vouchers.create', { kind });
    toast('Votre bon est prêt. Il s’appliquera à la prochaine occasion.');
  };
  const active = d.vouchers.filter((v) => v.status === 'active');
  return (
    <Screen cap="Avantages">
      <div class="prix" style={{ marginTop: 18 }} data-test="kilometres">
        {d.km.toLocaleString('fr-FR')} <small>km</small>
      </div>
      <p class="sous-titre" style={{ marginTop: 10, color: 'var(--texte-2)' }}>
        Niveau <b class={d.level.id}>{level.name}</b>.{' '}
        {next
          ? `Encore ${next.missing}\u00a0km avant le niveau ${LEVEL[next.id].name}, ${LEVEL[next.id].gives}.`
          : 'Vos bons coûtent 25 % de kilomètres en moins.'}
      </p>
      <div style={{ marginTop: 16 }}>
        <Gauge
          value={d.overYear}
          max={next ? next.missing + d.overYear : Math.max(1, d.overYear)}
          label={next ? `${d.overYear}\u00a0km sur ${next.missing + d.overYear}` : 'Dernier niveau atteint'}
        />
      </div>
      {d.nextExpiry && (
        <p class="petit faible" style={{ marginTop: 10 }}>
          Prochaine expiration le {plainDate(d.nextExpiry)}. Un kilomètre reste valable 12 mois.
        </p>
      )}

      {active.length > 0 && (
        <div class="section">
          <span class="repere">Vos bons</span>
          <div class="ligne-suite">
            {active.map((v) => (
              <div key={v.id} class="ligne">
                <span class="plein">
                  <span class="fort" style={{ display: 'block', fontSize: '1.03rem' }}>
                    {SERVICE[v.kind as keyof typeof SERVICE].name}
                  </span>
                  <span class="petit doux">Valable jusqu’au {plainDate(v.expiresAt)}</span>
                </span>
                <span class="fort">{euros(v.cap, { round: true })}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div class="section">
        <span class="repere">Échanger</span>
        <div class="pile pile-5">
          {d.services.map((s) => (
            <div key={s.kind}>
              <div class="rang entre">
                <span class="plein">
                  <span class="fort" style={{ display: 'block' }}>
                    {SERVICE[s.kind].name}
                  </span>
                  <span class="petit doux">{SERVICE[s.kind].text(s.cap)}</span>
                </span>
                <Button small kind="calme" disabled={!s.reachable || !s.covered} onClick={() => buy(s.kind, s.km)}>
                  {s.km} km
                </Button>
              </div>
              {!s.reachable ? (
                <div style={{ marginTop: 10 }}>
                  <Gauge value={d.km} max={s.km} height={5} label={`${d.km}\u00a0km sur ${s.km}`} />
                </div>
              ) : (
                !s.covered && (
                  <p class="petit orange">La cagnotte ne couvre pas encore ce service. Vos kilomètres restent acquis.</p>
                )
              )}
            </div>
          ))}
        </div>
      </div>

      <div class="section">
        <span class="repere">Missions du mois</span>
        <div class="pile pile-5">
          {d.missions.map((m) => (
            <div key={m.id}>
              <div class="rang entre haut">
                <span class="plein">
                  <span class="fort" style={{ display: 'block' }}>
                    {MISSION[m.id].name}
                  </span>
                  <span class="petit doux">{MISSION[m.id].text}</span>
                </span>
                <span class="fort chiffres" style={{ whiteSpace: 'nowrap' }}>
                  {m.done >= m.target ? 'Acquis' : `+${m.km}\u00a0km`}
                </span>
              </div>
              <div style={{ marginTop: 10 }}>
                <Gauge value={m.done} max={m.target} height={5} label={`${m.done} sur ${m.target}`} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div class="section">
        <span class="repere">Empreinte</span>
        {d.co2.rides ? (
          <>
            <div class="t2">{gco2(d.co2.grams)} de CO₂ évités</div>
            <p class="doux" style={{ marginTop: 8 }}>
              Sur {km(d.co2.distanceM)} et {plural(d.co2.rides, 'trajet')}, dont {d.co2.electric} en électrique.
            </p>
            <p class="petit faible" style={{ marginTop: 8 }}>
              Écart avec une voiture à essence, fabrication comprise : {PARAMS.co2.thermal} g par kilomètre contre{' '}
              {PARAMS.co2.electric} g en électrique (ICCT, juillet 2025, Union européenne). Un trajet en transports en commun
              reste plus sobre.
            </p>
          </>
        ) : (
          <p class="doux">Vos trajets en véhicule électrique seront comparés ici à ceux d’une voiture à essence.</p>
        )}
      </div>

      <div class="section">
        <span class="repere">Financement des bons</span>
        <p class="doux">
          Chaque course verse {PARAMS.loyalty.fundShare * 100}&nbsp;% de ce que {NAME} conserve à une cagnotte commune, qui
          rembourse les bons. Votre chauffeur ne paie rien.
        </p>
        <div class="rang entre" style={{ marginTop: 14 }}>
          <span>
            <span class="petit doux" style={{ display: 'block' }}>
              Cagnotte
            </span>
            <b class="t3 chiffres">{euros(d.fund.total)}</b>
          </span>
          <span style={{ textAlign: 'right' }}>
            <span class="petit doux" style={{ display: 'block' }}>
              Déjà promis
            </span>
            <b class="t3 chiffres">{euros(d.fund.promised)}</b>
          </span>
        </div>
      </div>

      {d.history.length > 0 && (
        <div class="section">
          <span class="repere">Historique</span>
          <div class="ligne-suite">
            {d.history.slice(0, 12).map((h) => (
              <div key={h.id} class="rang entre" style={{ minHeight: 46 }}>
                <span>
                  {GAIN[h.kind] ?? h.kind} <span class="petit doux">le {plainDate(h.at)}</span>
                </span>
                <span class="chiffres">{h.km > 0 ? `+${h.km}` : h.km} km</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div class="section">
        <Notice>
          <span class="petit">
            Les kilomètres n’ont pas de valeur en argent. Ils ne se vendent pas, ne se cèdent pas et ne servent que chez {NAME}.
          </span>
        </Notice>
      </div>
    </Screen>
  );
}
