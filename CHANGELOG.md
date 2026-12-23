# Journal des versions

Les versions suivent [SemVer](https://semver.org/lang/fr/). Tant que le premier chiffre est 0, une version peut changer l'API.

## [0.2.0] - 2026-12-23

Première version utilisable. Elle sert à préparer le test terrain avec dix chauffeurs.

### Client

- Réservation en quatre étapes sur un ruban, prix ferme avec son calcul, trajets habituels proposés.
- Chauffeur attitré, relais par ses confrères au même prix, suivi de la course sur la carte.
- Réservation sans compte depuis la page ou le code d'un chauffeur, lien de suivi à partager.
- Annulation, signalement, facture, preuve de réservation conforme à l'arrêté du 6 août 2025.
- Compte, préférences à bord, adresses enregistrées, export et suppression des données.
- Kilomètres, bons, missions, CO₂ évité, lieux à voir et avantages de commerces, sur accord explicite.
- Compte entreprise, relevé mensuel des factures à régler, réservation pour un tiers.

### Chauffeur

- Dossier de sept pièces vérifiées par une personne, avec alerte avant chaque échéance.
- Demandes avec le revenu net et le motif affichés avant la réponse, refus sans conséquence.
- Agenda, horaires, congés, tarif personnel, confrères, page publique et code à imprimer.
- Course en quatre gestes, attente calculée, guidage dans l'application de son choix.
- Revenus, plafond de commission, droit d'apport, factures numérotées, exports.

### Pilotage

- Dossiers à vérifier, courses sans solution, taxi de remplacement, signalements, commerces.
- Mesures du test terrain calculées en continu, données fictives exclues.

### Technique

- Un noyau commun au téléphone et au serveur, avec ou sans serveur.
- API documentée, PostgreSQL, signaux en direct, notifications chiffrées.
- Application installable depuis Safari, projet Xcode, déploiement Docker avec sauvegarde.
- Contrôles automatiques sur Chromium, WebKit et un iPhone simulé.

### Limites connues

- La position du chauffeur n'est partagée que si l'application reste à l'écran.
- Aucun argent ne passe par ROBERT, les prélèvements affichés sont une simulation.
- L'adresse e-mail et le téléphone ne sont pas vérifiés.
- Voir aussi [ce qui n'est pas vérifié](docs/TESTS.md#ce-qui-nest-pas-vérifié).

## [0.1.0] - 2026-12-23

Dossier stratégique : marché, modèle économique, conformité, direction visuelle. Sans code.
