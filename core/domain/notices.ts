import { NAME } from '../name.ts';
import { local } from './time.ts';

const at = (iso: string) => {
  const l = local(iso);
  return `le ${l.date.slice(8)}/${l.date.slice(5, 7)} à ${String(l.hour).padStart(2, '0')}:${String(l.minute).padStart(2, '0')}`;
};

/** Textes des notifications. Courts, factuels, compréhensibles sans ouvrir l'application. */
const TEXTS = {
  proposal: (d: any) => [
    'Nouvelle demande',
    `${d.to}, ${at(d.pickupAt)}. ${d.net} nets. Réponse attendue avant ${at(d.expiresAt).slice(-5)}.`,
  ],
  confirmed: (d: any) => ['Course confirmée', `${d.driver} vous prend en charge ${at(d.pickupAt)}.`],
  relay: (d: any) => ['Votre chauffeur n’est pas disponible', `La demande passe à ${d.driver ?? 'un confrère'}, au même prix.`],
  unassigned: (d: any) => [
    'Aucun chauffeur disponible',
    `Course ${d.number}, ${at(d.pickupAt)}. ${NAME} cherche une solution et vous répond.`,
  ],
  approaching: (d: any) => ['Votre chauffeur est en route', `${d.driver} arrive en ${d.car}, ${d.plate}.`],
  arrived: (d: any) => ['Votre chauffeur est arrivé', `${d.driver} vous attend. ${d.car}, ${d.plate}.`],
  // Courses prises sur la carte. La notification y ramène.
  live_approach: (d: any) => [`${d.driver} arrive`, `${d.car}, ${d.plate}. Suivez son approche sur la carte.`],
  live_arrived: (d: any) => [`${d.driver} est là`, `${d.car}, ${d.plate}.`],
  live_withdrawn: (d: any) => [
    `${d.driver} ne peut plus venir`,
    'Votre recherche continue : ouvrez la carte pour choisir une autre voiture.',
  ],
  live_cancelled: (d: any) => ['Course annulée', `${d.client} n’a plus besoin de vous.`],
  completed: (d: any) => ['Course terminée', `Reçu ${d.number} disponible.`],
  cancelled_by_client: (d: any) => [
    'Course annulée par le client',
    `${d.number}, ${at(d.pickupAt)}.${d.fee ? ` Frais dus : ${d.fee}.` : ''}`,
  ],
  released: (d: any) => ['Votre chauffeur a dû se retirer', `Nous cherchons un remplaçant au même prix pour ${at(d.pickupAt)}.`],
  taxi: () => ['Un taxi vous prend en charge', `${NAME} paie l’écart de prix, dans la limite de 20 €.`],
  introducer: (d: any) => ['Droit d’apport', `${d.amount} : un confrère a transporté l’un de vos clients.`],
  document_rejected: (d: any) => ['Pièce refusée', `${d.document} : ${d.reason}`],
  verified: () => ['Dossier accepté', 'Vous pouvez recevoir des demandes.'],
  suspended: (d: any) => ['Compte suspendu', d.reason],
  expiring: (d: any) => ['Pièce bientôt périmée', `${d.document} expire le ${d.on.split('-').reverse().join('/')}.`],
  due: (d: any) => [
    d.label,
    d.inKm !== null && d.inKm <= 1_500
      ? `À prévoir dans ${d.inKm.toLocaleString('fr-FR')} km.`
      : d.inDays === 0
        ? 'C’est aujourd’hui.'
        : `Dans ${d.inDays} jour${d.inDays > 1 ? 's' : ''}.`,
  ],
  submitted: (d: any) => ['Dossier chauffeur à vérifier', d.driver],
  company: (d: any) => ['Entreprise à valider', d.company],
  ticket: (d: any) => ['Nouveau signalement', d.subject],
  answer: (d: any) => ['Réponse à votre signalement', d.answer],
  mission: (d: any) => ['Mission accomplie', `${d.points} points de plus. ${d.what}.`],
  challenge: (d: any) => ['Défi du mois réussi', `${d.km} km sans échappement, tous ensemble. ${d.points} points pour vous.`],
  contest: (d: any) => [d.kept ? 'Événement de conduite maintenu' : 'Événement de conduite retiré', d.answer],
  alarm: (d: any) => [
    d.level === 'danger' ? 'Alerte : une personne est en danger' : 'Une personne est inquiète',
    `${d.name}, ${d.role === 'driver' ? 'chauffeur' : 'passager'}. Ouvrez le dossier et appelez.`,
  ],
  incident: (d: any) => [`Dossier ${d.number}, gravité ${d.severity}`, d.label],
  incident_answer: (d: any) => [`Réponse à votre dossier ${d.number}`, d.text],
  reminder: (d: any) => ['Départ dans une heure', `${d.from}, ${at(d.pickupAt)}.`],
} satisfies Record<string, (d: any) => [string, string]>;

export type NoticeKind = keyof typeof TEXTS;
export const noticeText = (kind: string, data: any): { title: string; body: string } => {
  const [title, body] = TEXTS[kind as NoticeKind]?.(data) ?? [NAME, ''];
  return { title, body };
};
export const euros = (cents: number) =>
  `${(cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
