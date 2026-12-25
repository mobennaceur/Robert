# Journal des versions

Les versions suivent [SemVer](https://semver.org/lang/fr/). Tant que le premier chiffre est 0, une version peut changer l'API.

## [0.4.1] - 2026-12-25

Corrections trouvées en parcourant la version 0.4.0 en ligne, dans WebKit et sur l'iPhone simulé.

### Ajouté

- Le premier écran du chauffeur dit ce que lui laisse une heure, une fois tout payé, et l'échéance qui presse. Chaque ligne ouvre son détail.

### Corrigé

- Sur un appareil sans accélération graphique, la carte pouvait rester vide pendant une course.
- Sur un téléphone lent, la carte laisse du temps aux gestes et au texte au lieu de dessiner sans relâche.
- « Plus propre » et « Mieux conduit » suivent exactement la valeur affichée ; la prévision s'annonce au dixième de kilo.
- Quand aucun relais ne répond, l'écran de partage montre le message qui part et propose de réessayer.
- Les boutons d'alerte et d'embarquement manquaient de contraste, surtout de jour.
- Le récit de route couvre tout le trajet et choisit le lieu le plus parlant de chaque étape. Stations, simples rues, accidents, crimes et deuils sont écartés.
- L'écran d'approche répète les émissions annoncées au moment du choix ; elles pouvaient changer d'un dixième de kilo.
- Après une coupure de réseau, la carte d'un trajet revient d'elle-même, même si le téléphone n'annonce pas le retour du réseau.
- Avec un texte agrandi, le panneau reste sous l'en-tête et garde son bouton principal à l'écran.
- Dans Safari, une conduite réelle n'était pas notée.
- La page d'un proche ne joint plus que le serveur qui tient le partage.
- Une suppression de compte efface aussi les messages et les pièces des dossiers d'incident.
- Les actions secondaires se reconnaissent à leur trait, au lieu de se confondre avec un titre.

## [0.4.0] - 2026-12-25

Cinq piliers deviennent des parcours complets, sur la carte. Chacun utilise les opérations de la plateforme, dans la simulation comme sur un serveur. L'écart avec la version précédente est mesuré dans [docs/GAP_ANALYSIS.md](docs/GAP_ANALYSIS.md).

### Ajouté

- **Green.** Bilan carbone de chaque course, émissions directes et amont séparées, kilomètres à vide compris, calcul affiché. Émissions mesurées sur les pleins. Quatre niveaux qui ne s'achètent pas, bilans et exports. Un compte entreprise a son propre bilan, avec ce que l'électrique lui ferait gagner.
- **Safe.** Veille du trajet, question avant toute alerte, lien de suivi chiffré pour un proche, bouclier sur tous les écrans, code sous contrainte, onze catégories d'incident avec leurs étapes.
- **Driver Score.** Conduite analysée dans le téléphone, note avec sa fourchette, freinage d'urgence épargné, conseil chiffré, contestation à effet immédiat. Aucune sanction automatique.
- **Driver Life.** Ce qui reste par heure une fois tout payé, comparaison des plateformes à coûts égaux, conseil de position jugé sur l'attente constatée, dépenses, carnet, rappels d'échéances, bornes libres, prix des carburants et fins de spectacles autour de soi, achats groupés.
- **Rewards.** Un livre de points pour le client et pour le chauffeur, chaque course avec le détail de ses raisons, et une cagnotte qui paie les avantages avant de les remettre. La ponctualité, la vigilance et les vraies pauses comptent. La fidélité d'un chauffeur suit ses mois d'activité, jamais le nombre de courses.
- **Relais du passager.** À bord, le téléphone du passager tient le suivi quand celui du chauffeur se tait.
- **Mesure de la conduite réelle** par la position et le capteur de mouvement du téléphone, pendant le service.
- **Essais guidés.** Quatre parcours à faire soi-même, validés par ce qui s'est réellement passé.
- Une page pour le proche, sans compte ni installation.

### Changé

- Les propositions se trient par prix, par émissions ou par conduite. L'ordre suit la valeur affichée ; à égalité, la moins chère passe devant.
- Les kilomètres de fidélité deviennent des points, un pour un. La base et les téléphones sont convertis à l'ouverture.
- **Base de données.** La migration `0002_piliers.sql` convertit les kilomètres. Un retour à la version 0.3 demande de restaurer une sauvegarde.
- Le lien de la carte porte aussi les opérations des piliers. Les comptes, la réservation et le pilotage gardent l'API.

### Limites connues

- Aucune équipe ne répond aux alertes ni aux dossiers.
- La vitesse n'est comparée à la limitation que dans la simulation, ou avec un serveur Valhalla à installer.
- La mesure de la conduite n'a pas été essayée sur un vrai téléphone en voiture.
- Aucun partenaire n'a signé ; aucune offre n'est montrée hors de la simulation.
- Le suivi s'arrête quand l'écran du chauffeur s'éteint avant la prise en charge.

## [0.3.0] - 2026-12-24

Refonte du produit et de l'expérience. La page d'accueil est une carte vivante, l'usage principal devient le départ immédiat. La vision est dans [docs/VISION_ROBERT_V2.md](docs/VISION_ROBERT_V2.md), l'état de chaque fonction dans [docs/ETAT_DES_FONCTIONS.md](docs/ETAT_DES_FONCTIONS.md).

### Ajouté

- **Retours ouverts.** Un chauffeur annonce sa direction, avec sa remise et le détour qu'il accepte ; un client monte moins cher sur un trajet qui se ferait à vide.
- **Temps réel.** Présence, recherche, demande et course sont quatre situations distinctes. Un serveur WebSocket relie les téléphones ; chaque étape d'une course est inscrite en base avant d'être annoncée, et une course survit au redémarrage.
- **Ville de simulation.** 42 chauffeurs et 150 clients virtuels dans les vraies rues de Paris, avec le même moteur que le réel et des identifiants séparés.
- **Salon d'essai.** Plusieurs vrais téléphones sur la même carte, sans serveur, par messages chiffrés de bout en bout.
- **Gain réel.** Avant de répondre, le chauffeur lit son net, les trajets à vide et l'effet sur son heure.
- **Suggestion de secteur.** Elle rapproche les recherches, le trajet et les confrères déjà sur place, et déconseille un trajet à vide qui ne se justifie pas.
- Signal de rencontre commun aux deux téléphones, attente jusqu'à la porte, récit de route, lieux qui paient une partie du trajet.
- Notifications quand le chauffeur accepte, arrive ou annule. Une demande publiée survit alors au téléphone verrouillé.
- Second service d'adresses et d'itinéraires, appelé quand le premier tarde.
- Sons courts, thème de jour réglé sur le soleil, taille de texte de l'iPhone suivie, guide d'installation.

### Changé

- L'agenda, les réservations à l'avance, les factures, la clientèle et les points vivent sur la page « Mon activité ». Les liens déjà partagés y mènent. Rien n'a été retiré ([ADR 0011](docs/adr/0011-carte-comme-entree-unique.md)).
- La recherche d'adresse n'envoie plus qu'un point arrondi au kilomètre.
- Une nouvelle version s'affiche à l'ouverture, sans attendre la fois suivante, et jamais pendant une course ou une saisie.
- Le serveur a une dépendance de plus, `ws`, et un réglage de plus, `ROBERT_DISPLAY`.

### Limites connues

- Le suivi s'arrête quand le chauffeur ouvre Waze ou éteint son écran.
- La part payée par un lieu est déduite, pas encore facturée à ce lieu.
- Aucun essai sur un iPhone réel. Voir [ce qui n'est pas vérifié](docs/TESTS.md#ce-qui-nest-pas-vérifié).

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
