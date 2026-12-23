/** Erreurs prévues, avec un code stable pour les clients de l'API et un message destiné à l'utilisateur. */
export const ERRORS = {
  invalid: [400, 'Une information saisie n’est pas valable.'],
  auth_required: [401, 'Connectez-vous pour continuer.'],
  bad_credentials: [401, 'Adresse e-mail ou mot de passe incorrect.'],
  forbidden: [403, 'Vous n’avez pas accès à cette action.'],
  not_found: [404, 'Cet élément n’existe pas ou n’est plus disponible.'],
  email_taken: [409, 'Un compte existe déjà avec cette adresse e-mail.'],
  phone_taken: [409, 'Un compte existe déjà avec ce numéro de téléphone.'],
  wrong_state: [409, 'Cette action n’est plus possible : la course a changé d’état.'],
  quote_expired: [409, 'Ce prix a expiré. Relancez le calcul.'],
  too_soon: [422, 'Le départ doit être prévu au moins 2 heures à l’avance.'],
  too_far: [422, 'Cette date dépasse la période de réservation ouverte.'],
  outside: [422, 'La première version couvre uniquement la France métropolitaine.'],
  same_place: [422, 'Le départ et l’arrivée sont au même endroit.'],
  driver_unavailable: [422, 'Ce chauffeur n’est pas disponible à cette heure.'],
  driver_not_verified: [422, 'Vos pièces doivent être acceptées avant la première course.'],
  documents_missing: [422, 'Il manque des pièces à votre dossier.'],
  not_enough_km: [422, 'Vous n’avez pas encore assez de kilomètres.'],
  fund_empty: [422, 'La cagnotte commune ne couvre pas encore ce service. Vos kilomètres restent acquis.'],
  bad_code: [422, 'Ce code n’est pas reconnu.'],
  link_unreadable: [422, 'Ce lien est incomplet. Demandez à votre correspondant de le renvoyer.'],
  payload_too_large: [413, 'Ce fichier dépasse la taille autorisée.'],
  rate_limited: [429, 'Trop de tentatives. Réessayez dans quelques minutes.'],
  geo_unavailable: [503, 'Le service d’adresses ne répond pas. Réessayez dans un instant.'],
  busy: [503, 'Trop de demandes arrivent en même temps. Réessayez dans un instant.'],
  internal: [500, 'Une erreur est survenue. Elle a été enregistrée.'],
} as const satisfies Record<string, [number, string]>;
export type ErrorCode = keyof typeof ERRORS;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly field: string | undefined;
  constructor(code: ErrorCode, options: { message?: string; field?: string } = {}) {
    super(options.message ?? ERRORS[code][1]);
    this.code = code;
    this.status = ERRORS[code][0];
    this.field = options.field;
  }
}
export const fail = (code: ErrorCode, options?: { message?: string; field?: string }): never => {
  throw new AppError(code, options);
};
