import { NAME } from '../../design/brand.tsx';
import { Gauge } from '../../design/ribbon.tsx';
import { Button, confirm, Loading, Notice, toast } from '../../design/ui.tsx';
import { euros, plainDate } from '../../format.ts';
import { call, me, useData } from '../../platform/session.ts';
import { Screen } from '../common/screen.tsx';

const LEVEL = {
  orange: { name: 'Orange', gives: '' },
  magenta: { name: 'Magenta', gives: 'qui ouvre la réservation 60 jours à l’avance' },
  cyan: { name: 'Cyan', gives: 'qui réduit le prix des avantages de 25 %' },
} as const;
const GAIN: Record<string, string> = {
  distance: 'Distance',
  zero: 'Sans échappement',
  low: 'Faibles émissions',
  shared: 'Retour partagé',
  mission: 'Mission',
  challenge: 'Défi collectif',
  reward: 'Avantage obtenu',
};

export function Advantages() {
  const { data: d } = useData('points.wallet', { side: 'client' });
  if (me.value?.client?.kind === 'company')
    return (
      <Screen cap="Avantages" title="Réservé aux particuliers">
        <p class="vide">
          Les points reviennent aux passagers qui voyagent pour eux-mêmes. Votre entreprise bénéficie d’un relevé mensuel et du
          même prix ferme.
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
        <p class="vide">Vos points sont conservés. Le programme reprendra dans une prochaine version.</p>
      </Screen>
    );
  const level = LEVEL[d.level.id];
  const next = d.level.next;
  const buy = async (r: (typeof d.rewards)[number]) => {
    if (
      !(await confirm({
        title: r.label,
        text: `${r.points}\u00a0points seront retirés de votre portefeuille. L’avantage est valable ${r.months} mois et s’applique tout seul.`,
        yes: `Échanger ${r.points}\u00a0points`,
      }))
    )
      return;
    await call('points.redeem', { side: 'client', id: r.id });
    toast('Votre avantage est prêt. Il s’appliquera à la prochaine occasion.');
  };
  const active = d.vouchers.filter((v) => v.status === 'active');
  return (
    <Screen cap="Avantages">
      <div class="prix" style={{ marginTop: 18 }} data-test="points">
        {d.points.toLocaleString('fr-FR')} <small>points</small>
      </div>
      <p class="sous-titre" style={{ marginTop: 10, color: 'var(--texte-2)' }}>
        Niveau <b class={d.level.id}>{level.name}</b>.{' '}
        {next
          ? `Encore ${next.missing}\u00a0points avant le niveau ${LEVEL[next.id].name}, ${LEVEL[next.id].gives}.`
          : 'Vos avantages coûtent 25 % de points en moins.'}
      </p>
      <div style={{ marginTop: 16 }}>
        <Gauge
          value={d.overYear}
          max={next ? next.missing + d.overYear : Math.max(1, d.overYear)}
          label={next ? `${d.overYear}\u00a0points sur ${next.missing + d.overYear}` : 'Dernier niveau atteint'}
        />
      </div>
      {d.nextExpiry && (
        <p class="petit faible" style={{ marginTop: 10 }}>
          Prochaine expiration le {plainDate(d.nextExpiry)}. Un point reste valable 12 mois.
        </p>
      )}

      {active.length > 0 && (
        <div class="section">
          <span class="repere">Vos avantages en attente</span>
          <div class="ligne-suite">
            {active.map((v) => (
              <div key={v.id} class="ligne">
                <span class="plein">
                  <span class="fort" style={{ display: 'block', fontSize: '1.03rem' }}>
                    {v.label}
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
          {d.rewards.map((r) => (
            <div key={r.id}>
              <div class="rang entre">
                <span class="plein">
                  <span class="fort" style={{ display: 'block' }}>
                    {r.label}
                  </span>
                  <span class="petit doux">{r.what}</span>
                </span>
                <Button small kind="calme" disabled={r.state !== 'ready'} onClick={() => buy(r)}>
                  {r.points} points
                </Button>
              </div>
              {r.state === 'points' && (
                <div style={{ marginTop: 10 }}>
                  <Gauge value={d.points} max={r.points} height={5} label={`${d.points}\u00a0points sur ${r.points}`} />
                </div>
              )}
              {r.state === 'fund' && (
                <p class="petit orange">La cagnotte ne couvre pas encore cet avantage. Vos points restent acquis.</p>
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
                    {m.serves}
                  </span>
                </span>
                <span class="fort chiffres" style={{ whiteSpace: 'nowrap' }}>
                  {m.paid ? 'Acquis' : `+${m.points}\u00a0points`}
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
        <span class="repere">Qui paie vos avantages</span>
        <p class="doux">
          Chaque course verse {d.fund.share * 100}&nbsp;% de ce que {NAME} conserve à une cagnotte commune, qui paie les
          avantages. Votre chauffeur touche toujours son prix entier.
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
                <span class="chiffres">{h.points > 0 ? `+${h.points}` : h.points} points</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div class="section">
        <Notice>
          <span class="petit">
            Les points ne sont pas de l’argent. Ils ne s’achètent pas, ne se vendent pas et ne servent que chez {NAME}.
          </span>
        </Notice>
      </div>
    </Screen>
  );
}
