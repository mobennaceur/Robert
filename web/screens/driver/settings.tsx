import { useEffect, useState } from 'preact/hooks';
import { PARAMS, type Tariff } from '../../../core/domain/params.ts';
import { price } from '../../../core/domain/pricing.ts';
import type { Exceptions, Slots, Weekly } from '../../../core/domain/schedule.ts';
import { addDays, fromLocal, local } from '../../../core/domain/time.ts';
import { NAME } from '../../design/brand.tsx';
import { Icon } from '../../design/icons.tsx';
import { Button, Field, Loading, Notice, Switch, toast } from '../../design/ui.tsx';
import { clock, DAY_NAMES, day, euros } from '../../format.ts';
import { call, loadMe, mode, now, useData } from '../../platform/session.ts';
import { Screen } from '../common/screen.tsx';

const read = (v: string) => Math.round(Number(v.replace(',', '.')) * 100);
const show = (c: number) => (c / 100).toFixed(2).replace('.', ',').replace(/,00$/, '');

/** Le chauffeur fixe ses prix. Trois trajets types montrent aussitôt l'effet, et le minimum du secteur le protège. */
export function TariffScreen() {
  const { data } = useData('driver.get');
  const [f, setF] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (!data || f) return;
    const t = data.driver.tariff as Tariff;
    setF({
      base: show(t.base),
      perKm: show(t.perKm),
      perMin: show(t.perMin),
      minimum: show(t.minimum),
      night: String(Math.round(t.nightRate * 100)),
      waitingPerMin: show(t.waitingPerMin),
      free: String(t.freeWaitingMin),
    });
  }, [data]);
  if (!data || !f)
    return (
      <Screen cap="Mes prix" parent="compte" right={<span />}>
        <Loading />
      </Screen>
    );
  const tariff: Tariff = {
    base: read(f.base),
    perKm: read(f.perKm),
    perMin: read(f.perMin),
    minimum: read(f.minimum),
    nightRate: Number(f.night) / 100,
    waitingPerMin: read(f.waitingPerMin),
    freeWaitingMin: Math.round(Number(f.free)),
  };
  const valid = Object.values(tariff).every((v) => Number.isFinite(v) && v >= 0);
  const noon = fromLocal(addDays(local(now()).date, 1), 13 * 60);
  const samples = [
    ['5 km en ville, 20 min', 5_000, 1_200],
    ['20 km, 40 min', 20_000, 2_400],
    ['Aéroport, 35 km, 50 min', 35_000, 3_000],
  ] as const;
  const set = (k: string) => (v: string) => setF({ ...f, [k]: v });
  const money = (k: string, label: string) => <Field label={label} value={f[k]} onInput={set(k)} inputMode="decimal" />;
  return (
    <Screen
      cap="Mes prix"
      parent="compte"
      right={<span />}
      title="Vos prix, votre clientèle"
      sub="Ils s’appliquent à toute personne qui réserve avec vous. Un client déjà servi garde le prix annoncé."
    >
      <div class="section pile pile-5">
        <div class="paire">
          {money('base', 'Prise en charge, €')}
          {money('minimum', 'Prix minimal, €')}
        </div>
        <div class="paire">
          {money('perKm', 'Par kilomètre, €')}
          {money('perMin', 'Par minute, €')}
        </div>
        <Field label="Majoration de nuit, 22 h à 6 h, en %" value={f.night} onInput={set('night')} inputMode="numeric" />
        <div class="paire">
          <Field label="Attente incluse, min" value={f.free} onInput={set('free')} inputMode="numeric" />
          {money('waitingPerMin', 'Attente, € par min')}
        </div>
      </div>
      {valid && (
        <div class="section">
          <span class="repere">Ce que paie votre client</span>
          <div class="ligne-suite">
            {samples.map(([label, distanceM, durationS]) => {
              const p = price({ tariff, distanceM, durationS, pickupAt: noon, takeRate: PARAMS.fees.technical });
              const raised = p.floor >= 50 && p.total > tariff.minimum;
              return (
                <div key={label} class="rang entre" style={{ minHeight: 56 }}>
                  <span class="plein">
                    {label}
                    {raised && (
                      <span class="petit orange" style={{ display: 'block' }}>
                        Relevé au minimum du secteur
                      </span>
                    )}
                  </span>
                  <span style={{ textAlign: 'right' }}>
                    <b class="chiffres fort">{euros(p.total)}</b>
                    <span class="petit doux chiffres" style={{ display: 'block' }}>
                      {euros(Math.round(p.total * (1 - PARAMS.fees.technical)))} nets
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
          <p class="petit doux" style={{ marginTop: 12 }}>
            Quel que soit votre tarif, vous touchez au moins {euros(PARAMS.floors.perRide, { round: true })} par course,{' '}
            {euros(PARAMS.floors.perHour, { round: true })} par heure et {euros(PARAMS.floors.perKm, { round: true })} par
            kilomètre, nets de prélèvement.
          </p>
        </div>
      )}
      <div class="section pile">
        <Button
          disabled={!valid}
          onClick={async () => {
            await call('driver.tariff', tariff);
            toast('Vos prix sont enregistrés.');
          }}
        >
          Enregistrer mes prix
        </Button>
        <Button
          kind="calme"
          onClick={() => {
            const t = PARAMS.defaultTariff;
            setF({
              base: show(t.base),
              perKm: show(t.perKm),
              perMin: show(t.perMin),
              minimum: show(t.minimum),
              night: String(t.nightRate * 100),
              waitingPerMin: show(t.waitingPerMin),
              free: String(t.freeWaitingMin),
            });
          }}
        >
          Reprendre la grille proposée
        </Button>
      </div>
    </Screen>
  );
}

const parse = (v: string) => {
  const [h, m] = v.split(':').map(Number);
  return h * 60 + (m || 0);
};
const input = (m: number) => clock(Math.min(1_439, m));

export function ScheduleScreen() {
  const { data } = useData('driver.get');
  const [weekly, setWeekly] = useState<Weekly | null>(null);
  const [exceptions, setExceptions] = useState<Exceptions>({});
  const [off, setOff] = useState('');
  useEffect(() => {
    if (!data || weekly) return;
    setWeekly(data.driver.weekly);
    setExceptions(data.driver.exceptions);
  }, [data]);
  if (!data || !weekly)
    return (
      <Screen cap="Mes horaires" parent="compte" right={<span />}>
        <Loading />
      </Screen>
    );
  const change = (i: number, slots: Slots) => setWeekly(weekly.map((s, k) => (k === i ? slots : s)));
  const save = async (w = weekly, e = exceptions) => {
    await call('driver.schedule', { weekly: w, exceptions: e });
    toast('Vos horaires sont enregistrés.');
  };
  const today = local(now()).date;
  return (
    <Screen
      cap="Mes horaires"
      parent="compte"
      right={<span />}
      title="Quand vous travaillez"
      sub="Les demandes n’arrivent que pour des trajets qui tiennent dans ces heures."
    >
      <div class="section ligne-suite">
        <Switch
          label="En pause"
          hint="Plus aucune demande, tant que la pause dure. Vos courses confirmées restent."
          on={data.driver.paused}
          onChange={async (paused) => {
            await call('driver.save', { paused });
            await loadMe();
          }}
        />
        <Switch
          label="Recevoir des demandes du réseau"
          hint="En plus de vos clients et des relais de vos confrères."
          on={data.driver.acceptsNetwork}
          onChange={(acceptsNetwork) => call('driver.save', { acceptsNetwork })}
        />
      </div>
      <div class="section">
        <span class="repere">Semaine</span>
        <div class="ligne-suite">
          {DAY_NAMES.map((name, i) => {
            const slot = weekly[i][0] as [number, number] | undefined;
            return (
              <div key={name} class="journee-type">
                <span class="fort" style={{ fontSize: '1.03rem' }}>
                  {name[0].toUpperCase() + name.slice(1)}
                </span>
                {slot ? (
                  <span class="plage">
                    <input
                      type="time"
                      step={900}
                      aria-label={`${name}, début`}
                      value={input(slot[0])}
                      onInput={(e) =>
                        (e.target as HTMLInputElement).value &&
                        change(i, [[parse((e.target as HTMLInputElement).value), slot[1]]])
                      }
                    />
                    <input
                      type="time"
                      step={900}
                      aria-label={`${name}, fin`}
                      value={input(slot[1])}
                      onInput={(e) =>
                        (e.target as HTMLInputElement).value &&
                        change(i, [[slot[0], parse((e.target as HTMLInputElement).value)]])
                      }
                    />
                  </span>
                ) : (
                  <span class="faible">Repos</span>
                )}
                <button
                  type="button"
                  class="bascule"
                  role="switch"
                  aria-checked={!!slot}
                  aria-label={`Travailler le ${name}`}
                  onClick={() => change(i, slot ? [] : [[420, 1_260]])}
                >
                  <span class="piste" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <div class="section">
        <span class="repere">Congés</span>
        <div class="ligne-suite">
          {Object.keys(exceptions)
            .filter((d) => d >= today)
            .sort()
            .map((d) => (
              <div key={d} class="rang entre" style={{ minHeight: 52 }}>
                <span>{day(d)}</span>
                <button
                  type="button"
                  class="pastille nue"
                  aria-label={`Retirer le congé du ${day(d)}`}
                  onClick={() => {
                    const { [d]: _gone, ...rest } = exceptions;
                    setExceptions(rest);
                  }}
                >
                  <Icon name="trash" size={20} />
                </button>
              </div>
            ))}
        </div>
        <div class="rang" style={{ alignItems: 'flex-end', marginTop: 8 }}>
          <div class="plein">
            <Field label="Jour de congé" type="date" min={today} value={off} onInput={setOff} />
          </div>
          <Button
            small
            kind="calme"
            disabled={!off}
            onClick={() => {
              setExceptions({ ...exceptions, [off]: [] });
              setOff('');
            }}
          >
            Ajouter
          </Button>
        </div>
      </div>
      <div class="section">
        <Button onClick={() => save()}>Enregistrer mes horaires</Button>
      </div>
    </Screen>
  );
}

export function RelaysScreen() {
  const { data } = useData('driver.get');
  const [slug, setSlug] = useState('');
  if (!data)
    return (
      <Screen cap="Mes confrères" parent="compte" right={<span />}>
        <Loading />
      </Screen>
    );
  const relays = data.relays;
  const save = (list: string[]) => call('driver.relays', { slugs: list });
  const slugs = relays.map((r) => r.slug);
  const move = (i: number) => {
    const next = [...slugs];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    return save(next);
  };
  return (
    <Screen
      cap="Mes confrères"
      parent="compte"
      right={<span />}
      title="Qui vous remplace"
      sub={`Quand vous n’êtes pas libre, la demande passe à vos confrères dans cet ordre. Votre client reste le vôtre et vous touchez ${PARAMS.fees.introducerShare * 100} % de la course pendant 24 mois.`}
    >
      <ol class="section">
        {relays.map((r, i) => (
          <li key={r.id} class="pas" style={{ gridTemplateColumns: '30px 1fr auto auto' }}>
            <span class="rond fait">{i + 1}</span>
            <span>
              <span class="fort" style={{ display: 'block' }}>
                {r.name}
              </span>
              <span class={`petit ${r.ready ? 'doux' : 'orange'}`}>
                {r.ready ? 'Peut recevoir vos demandes' : 'Pas disponible en ce moment'}
              </span>
            </span>
            {i > 0 ? (
              <button type="button" class="pastille nue" aria-label={`Faire passer ${r.name} avant`} onClick={() => move(i)}>
                <span style={{ transform: 'rotate(90deg)', display: 'grid' }}>
                  <Icon name="back" size={20} />
                </span>
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              class="pastille nue"
              aria-label={`Retirer ${r.name}`}
              onClick={() => save(slugs.filter((s) => s !== r.slug))}
            >
              <Icon name="trash" size={20} />
            </button>
          </li>
        ))}
        {!relays.length && (
          <li class="vide">
            Aucun confrère pour le moment. Choisissez des personnes dont vous répondriez auprès de vos clients.
          </li>
        )}
      </ol>
      {relays.length < PARAMS.dispatch.maxRelays && (
        <form
          class="section pile pile-4"
          onSubmit={(e) => {
            e.preventDefault();
            save([...slugs, slug])
              .then(() => setSlug(''))
              .catch((err) => toast(err.message, { bad: true }));
          }}
        >
          <Field
            label={`Adresse ${NAME} du confrère`}
            value={slug}
            onInput={setSlug}
            placeholder="sonia-3c1b"
            autoCapitalize="none"
            autoComplete="off"
            hint="Il la trouve dans Ma page. Cinq confrères au maximum."
          />
          <Button type="submit" disabled={slug.trim().length < 3}>
            Ajouter ce confrère
          </Button>
        </form>
      )}
      {mode.value === 'local' && (
        <div class="section">
          <Notice>
            <span class="petit">
              Le relais demande un serveur commun : deux téléphones autonomes ne peuvent pas se passer une course tout seuls.
            </span>
          </Notice>
        </div>
      )}
    </Screen>
  );
}
