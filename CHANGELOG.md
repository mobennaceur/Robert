# Journal des versions

Les versions suivent [SemVer](https://semver.org/lang/fr/). Tant que le premier chiffre est 0, une version peut changer l'API.

## [0.3.0] - en préparation

Refonte du produit et de l'expérience : la page d'accueil devient une carte vivante. La vision est dans [docs/VISION_ROBERT_V2.md](docs/VISION_ROBERT_V2.md).

### Ajouté

- Monde temps réel : présences, recherches, demandes et courses sont quatre états distincts, avec des règles de visibilité écrites et testées.
- Retours ouverts : un chauffeur annonce sa direction, un client monte moins cher sur un trajet qui se ferait à vide.
- Ville de simulation : 42 chauffeurs et 150 clients virtuels dans les vraies rues de Paris, avec le même moteur que le réel. Elle porte ses propres identifiants et ne parle à aucun serveur.
- Gain réel affiché au chauffeur avant sa réponse, trajets à vide et coût au kilomètre compris.
- Signal de rencontre commun aux deux téléphones, attente jusqu'à la porte, récit de route tiré de Wikipédia.
- Second service d'adresses, appelé quand le premier ne répond pas.

### Changé

- L'agenda, les réservations à l'avance, les factures et la clientèle vivent maintenant sur la page « Mon activité ». Les liens déjà partagés y mènent.

- Serveur temps réel par WebSocket : chaque étape d'une course est enregistrée avant d'être annoncée, une course survit au redémarrage du serveur, et sa facture est produite à l'arrivée.
- Salon d'essai : plusieurs vrais téléphones sur la même carte, sans serveur. Les messages sont chiffrés de bout en bout.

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
