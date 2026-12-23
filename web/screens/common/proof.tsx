import type { RideView } from '../../../core/api/lib.ts';
import { local } from '../../../core/domain/time.ts';
import { Sheet } from '../../design/ui.tsx';
import { phone, plainDate, time } from '../../format.ts';

/** Date complète : un contrôle se fait sur un jour et une heure, « demain » ne prouve rien. */
const at = (moment: string) => `${plainDate(local(moment).date)} à ${time(moment)}`;

/**
 * Justificatif de réservation préalable. Les mentions sont celles de l'arrêté du 6 août 2025 (JORFTEXT000052153206),
 * qui a remplacé celui du 30 juillet 2013.
 */
export function ProofSheet({ ride: r, open, onClose }: { ride: RideView; open: boolean; onClose: () => void }) {
  const d = r.driver;
  if (!d) return null;
  const other = !!r.bookedBy && r.bookedBy !== r.passenger.name;
  const rows: [string, string][] = [
    ['Exploitant', d.legalName || d.name],
    ['Numéro d’identification (SIREN)', d.siren || 'Non transmis'],
    ['Inscription au registre VTC', d.registryNumber || 'Non renseignée'],
    ['Coordonnées de l’exploitant', [phone(d.phone) || 'Téléphone masqué après la course', d.address].filter(Boolean).join(', ')],
    ['Client', r.bookedBy || r.passenger.name],
    ...(other ? [['Passager', r.passenger.name] as [string, string]] : []),
    [other ? 'Téléphone du passager' : 'Téléphone du client', phone(r.passenger.phone) || 'Masqué après la course'],
    ['Réservation enregistrée le', at(r.createdAt)],
    ['Prise en charge le', at(r.pickupAt)],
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
