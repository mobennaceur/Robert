/**
 * Déclaration et traitement d'un incident. Chaque catégorie porte sa gravité, sa première mesure et sa marche à suivre.
 * Une décision qui touche quelqu'un (suspension, remboursement, transmission) est toujours prise par une personne.
 */
export type Severity = 1 | 2 | 3 | 4;
export type Category =
  'driving' | 'behaviour' | 'assault' | 'accident' | 'vehicle' | 'lost' | 'price' | 'aggressive' | 'damage' | 'unpaid' | 'other';
export type IncidentStatus = 'received' | 'review' | 'waiting' | 'closed';

export type Procedure = {
  label: string;
  who: ('client' | 'driver')[];
  severity: Severity;
  /** Objectif de première réponse, en heures. Il suppose une équipe en service : aucune n'existe tant que le service n'est pas ouvert. */
  answerH: number;
  /** Les deux personnes ne sont plus mises en relation, sans que l'autre sache pourquoi. */
  apart: boolean;
  steps: string[];
  proofs: string;
};
export const PROCEDURES: Record<Category, Procedure> = {
  assault: {
    label: 'Agression, menace ou harcèlement',
    who: ['client', 'driver'],
    severity: 4,
    answerH: 2,
    apart: true,
    steps: [
      'Mettez-vous en sécurité, puis faites le 17 ou le 112. Par SMS : 114.',
      'Le trajet, les horaires, la voiture et les vérifications de la course sont joints au dossier.',
      'Vous ne serez plus mis en relation avec cette personne.',
      'Une personne étudie le dossier et entend les deux parties. Elle ne dit pas qui a signalé.',
      'Vous pouvez porter plainte à tout moment. Le dossier est remis à la justice sur sa demande.',
    ],
    proofs: 'Photo de blessure ou de dégât, capture de message, certificat médical.',
  },
  accident: {
    label: 'Accident de la route',
    who: ['client', 'driver'],
    severity: 4,
    answerH: 2,
    apart: false,
    steps: [
      'Protégez les lieux, faites le 15 ou le 112 si quelqu’un est blessé.',
      'Remplissez un constat amiable. Un passager blessé est toujours indemnisé par l’assurance du véhicule.',
      'Le chauffeur prévient son assureur dans les cinq jours ouvrés.',
      'Une personne vous recontacte et garde les données de la course.',
    ],
    proofs: 'Constat amiable, photos des véhicules, certificat médical.',
  },
  driving: {
    label: 'Conduite dangereuse',
    who: ['client'],
    severity: 3,
    answerH: 24,
    apart: true,
    steps: [
      'Les événements de conduite de cette course sont relus par une personne.',
      'Le chauffeur est entendu avant toute décision. Son score ne suffit jamais à le sanctionner.',
      'Vous recevez la réponse et ce qui a été décidé.',
    ],
    proofs: 'Heure et rue de ce que vous avez vu.',
  },
  behaviour: {
    label: 'Propos ou comportement déplacé',
    who: ['client'],
    severity: 3,
    answerH: 24,
    apart: true,
    steps: [
      'Vous ne serez plus mis en relation avec ce chauffeur.',
      'Une personne étudie le dossier et entend le chauffeur, sans lui dire qui a signalé.',
      'Vous recevez la réponse et ce qui a été décidé.',
    ],
    proofs: 'Capture de message, heure des faits.',
  },
  aggressive: {
    label: 'Passager agressif ou dangereux',
    who: ['driver'],
    severity: 3,
    answerH: 24,
    apart: true,
    steps: [
      'Arrêtez-vous dans un lieu éclairé et fréquenté. Vous pouvez mettre fin à la course.',
      'En danger, faites le 17 ou le 112.',
      'Ce client ne vous sera plus proposé. Un refus ou un arrêt pour raison de sécurité ne change ni votre score ni votre place.',
      'Une personne étudie le dossier et vous répond.',
    ],
    proofs: 'Photo d’un dégât, capture de message.',
  },
  damage: {
    label: 'Voiture salie ou abîmée',
    who: ['driver'],
    severity: 2,
    answerH: 48,
    apart: false,
    steps: [
      'Photographiez avant de nettoyer.',
      'Joignez la facture de nettoyage ou de réparation.',
      'Le client est invité à répondre. Sans accord, le médiateur de la consommation peut être saisi.',
    ],
    proofs: 'Photos datées, facture.',
  },
  unpaid: {
    label: 'Course non réglée',
    who: ['driver'],
    severity: 2,
    answerH: 48,
    apart: true,
    steps: [
      'La facture et le trajet sont joints au dossier.',
      'Un rappel part au client. Sans règlement, il ne peut plus réserver.',
    ],
    proofs: 'Aucune : la course suffit.',
  },
  vehicle: {
    label: 'Voiture ou chauffeur différents',
    who: ['client'],
    severity: 3,
    answerH: 24,
    apart: true,
    steps: [
      'Ne montez pas si la plaque ou la couleur du signal ne correspondent pas.',
      'La fiche du chauffeur et ses pièces sont contrôlées à nouveau.',
    ],
    proofs: 'Photo de la plaque.',
  },
  lost: {
    label: 'Objet oublié',
    who: ['client'],
    severity: 1,
    answerH: 24,
    apart: false,
    steps: [
      'Votre chauffeur reçoit la description de l’objet.',
      'Vous convenez ensemble du retour ; il peut demander le prix du trajet.',
    ],
    proofs: 'Description ou photo de l’objet.',
  },
  price: {
    label: 'Prix contesté',
    who: ['client', 'driver'],
    severity: 1,
    answerH: 48,
    apart: false,
    steps: [
      'Le prix annoncé est ferme : il est comparé à ce qui a été demandé.',
      'La différence est rendue si elle est constatée.',
    ],
    proofs: 'Reçu ou capture du paiement.',
  },
  other: {
    label: 'Autre',
    who: ['client', 'driver'],
    severity: 1,
    answerH: 48,
    apart: false,
    steps: ['Une personne lit votre message et vous répond.'],
    proofs: 'Ce qui aide à comprendre.',
  },
};
export const CATEGORIES = Object.keys(PROCEDURES) as Category[];

/** Passages autorisés d'un statut à l'autre. Un dossier clos peut être rouvert par la personne qui l'a déposé. */
const NEXT: Record<IncidentStatus, IncidentStatus[]> = {
  received: ['review', 'closed'],
  review: ['waiting', 'closed'],
  waiting: ['review', 'closed'],
  closed: ['review'],
};
export const canMove = (from: IncidentStatus, to: IncidentStatus) => NEXT[from].includes(to);
/** Les pièces d'un dossier clos sont effacées après un an, sauf demande de la justice. Le dossier, sans pièce, après trois ans. */
export const KEEP = { proofsMonths: 12, fileMonths: 36 } as const;
