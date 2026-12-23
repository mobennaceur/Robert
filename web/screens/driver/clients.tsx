import { Button, Loading, Row } from '../../design/ui.tsx';
import { euros, phone, plainDate, plural } from '../../format.ts';
import { saveFile } from '../../platform/native.ts';
import { useData } from '../../platform/session.ts';
import { RideCard } from '../common/ride-parts.tsx';
import { Screen } from '../common/screen.tsx';

/** Le portefeuille du chauffeur : sa clientèle, exportable à tout moment. */
export function Clients() {
  const { data } = useData('driver.clients');
  const csv = () => {
    const cell = (v: unknown) =>
      `"${(/^[=+\-@]/.test(String(v ?? '')) && !/^\+33\d{9}$/.test(String(v)) ? `'${v}` : String(v ?? '')).replaceAll('"', '""')}"`;
    const head = ['Nom', 'Téléphone', 'E-mail', 'Client depuis', 'Courses', 'Montant TTC', 'Dernière course'];
    const lines = (data ?? []).map((c) => [
      c.name,
      c.phone,
      c.email,
      c.since?.slice(0, 10),
      c.rides,
      (c.spent / 100).toFixed(2).replace('.', ','),
      c.last?.slice(0, 10),
    ]);
    saveFile('ma-clientele.csv', 'text/csv', `\ufeff${[head, ...lines].map((l) => l.map(cell).join(';')).join('\n')}`);
  };
  return (
    <Screen
      cap="Clientèle"
      title={data?.length ? plural(data.length, 'client') : 'Votre clientèle'}
      sub={data?.length ? 'Ils vous restent attachés, y compris quand un confrère les transporte.' : undefined}
    >
      {!data ? (
        <Loading />
      ) : (
        <>
          {!data.length && (
            <p class="vide">
              Faites scanner votre code à vos passagers. Dès leur première réservation, ils rejoignent votre clientèle et vous les
              gardez.
            </p>
          )}
          <div class="ligne-suite" style={{ marginTop: 16 }}>
            {data.map((c) => (
              <Row
                key={c.id}
                title={c.name}
                text={
                  <>
                    {c.rides ? `${plural(c.rides, 'course')}, ${euros(c.spent, { round: true })}` : 'Aucune course terminée'}
                    {c.last && `. Dernière le ${plainDate(c.last)}`}
                    {c.withPeers > 0 && `. ${c.withPeers} avec un confrère`}
                  </>
                }
                end={
                  c.phone ? (
                    <a class="lien" href={`tel:${c.phone}`} aria-label={`Appeler ${c.name}, ${phone(c.phone)}`}>
                      {phone(c.phone)}
                    </a>
                  ) : null
                }
              />
            ))}
          </div>
          <div class="section pile">
            <Button icon="qr" href="#/ma-page">
              Faire venir un client
            </Button>
            {data.length > 0 && (
              <Button kind="calme" icon="download" onClick={csv}>
                Exporter ma clientèle
              </Button>
            )}
          </div>
        </>
      )}
    </Screen>
  );
}

export function History() {
  const { data } = useData('driver.history');
  return (
    <Screen cap="Historique" parent="revenus" right={<span />} title="Toutes mes courses">
      {!data ? (
        <Loading />
      ) : data.length ? (
        <ul class="liste" style={{ marginTop: 18 }}>
          {data.map((r) => (
            <li key={r.id}>
              <RideCard ride={r} href={`#/course/${r.id}`} end={r.passenger.name} />
            </li>
          ))}
        </ul>
      ) : (
        <p class="vide">Vos courses terminées s’afficheront ici.</p>
      )}
    </Screen>
  );
}
