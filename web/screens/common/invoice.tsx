import type { Output } from '../../../core/api/index.ts';
import { Button, Loading } from '../../design/ui.tsx';
import { euros, plainDate } from '../../format.ts';
import { space, useData } from '../../platform/session.ts';
import { Screen } from './screen.tsx';

type Invoice = Output<'invoices.forRide'>;

export function InvoicePage({ rideId }: { rideId: string }) {
  const { data, error } = useData('invoices.forRide', { id: rideId });
  return <InvoiceView invoice={data} error={error} parent={space.value === 'driver' ? `course/${rideId}` : `trajet/${rideId}`} />;
}
export function GuestInvoice({ token }: { token: string }) {
  const { data, error } = useData('public.invoice', { token });
  return <InvoiceView invoice={data} error={error} parent={`suivi/${token}`} />;
}

const FORM: Record<string, string> = { company: '', sole: 'Entrepreneur individuel', micro: 'Entrepreneur individuel' };

function InvoiceView({
  invoice: i,
  error,
  parent,
}: {
  invoice: Invoice | undefined;
  error: { message: string } | null;
  parent: string;
}) {
  if (!i)
    return (
      <Screen cap="Facture" parent={parent} right={<span />}>
        {error ? <p class="vide">{error.message}</p> : <Loading />}
      </Screen>
    );
  return (
    <Screen cap="Facture" parent={parent} right={<span />}>
      <article class="recu">
        <div class="rang entre haut">
          <div>
            <div class="repere">Facture</div>
            <div class="t2 chiffres" style={{ marginTop: 6 }}>
              {i.number}
            </div>
          </div>
          <div class="petit doux" style={{ textAlign: 'right' }}>
            Émise le {plainDate(i.issuedAt)}
            <br />
            Payable à réception
          </div>
        </div>
        <div class="paire petit">
          <div>
            <b>{i.seller.name}</b>
            <br />
            {FORM[i.seller.form] && (
              <>
                {FORM[i.seller.form]}
                <br />
              </>
            )}
            {i.seller.address}
            <br />
            SIREN {i.seller.siren}
            <br />
            Registre VTC {i.seller.registry}
          </div>
          <div>
            <span class="doux">Client</span>
            <br />
            <b>{i.buyer.name}</b>
            {i.buyer.siren && (
              <>
                <br />
                SIREN {i.buyer.siren}
              </>
            )}
          </div>
        </div>
        <div class="ligne-suite">
          {i.lines.map((l: { label: string; amount: number }) => (
            <div key={l.label} class="rang entre haut" style={{ padding: '10px 0' }}>
              <span>{l.label}</span>
              <span class="chiffres">{euros(l.amount)}</span>
            </div>
          ))}
        </div>
        <div>
          <div class="rang entre petit doux">
            <span>Total HT</span>
            <span class="chiffres">{euros(i.totals.ht)}</span>
          </div>
          {i.totals.mention ? (
            <p class="petit doux">{i.totals.mention}</p>
          ) : (
            <div class="rang entre petit doux">
              <span>TVA {Math.round(i.totals.vatRate * 100)} %</span>
              <span class="chiffres">{euros(i.totals.vat)}</span>
            </div>
          )}
          <div class="rang entre t3" style={{ marginTop: 8 }}>
            <span>Total TTC</span>
            <span class="chiffres">{euros(i.totals.ttc)}</span>
          </div>
        </div>
      </article>
      <div class="section sans-papier">
        <Button kind="calme" icon="download" onClick={() => print()}>
          Imprimer ou enregistrer en PDF
        </Button>
      </div>
    </Screen>
  );
}
