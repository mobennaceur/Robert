import type { RideView } from '../../../core/api/lib.ts';
import { Sheet } from '../../design/ui.tsx';
import { phone, when } from '../../format.ts';

/** Justificatif de réservation préalable. Les mentions suivent l'arrêté du 30 juillet 2013. */
export function ProofSheet({ ride: r, open, onClose }: { ride: RideView; open: boolean; onClose: () => void }) {
  const d = r.driver;
  if (!d) return null;
  const rows: [string, string][] = [
    ['Exploitant', d.legalName || d.name],
    ['Inscription au registre VTC', d.registryNumber || 'Non renseignée'],
    ['Téléphone de l’exploitant', phone(d.phone) || 'Masqué après la course'],
    ['Client', r.passenger.name],
    ['Téléphone du client', phone(r.passenger.phone) || 'Masqué après la course'],
    ['Réservation enregistrée', when(r.createdAt)],
    ['Prise en charge', when(r.pickupAt)],
    ['Lieu de prise en charge', r.from.label],
    ['Véhicule', `${d.car}, ${d.plate}`],
    ['Référence', r.number],
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Preuve de réservation">
      <dl class="ligne-suite">
        {rows.map(([k, v]) => (
          <div key={k} style={{ padding: '11px 0' }}>
            <dt class="petit doux">{k}</dt>
            <dd class="fort" style={{ marginTop: 3 }}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}
