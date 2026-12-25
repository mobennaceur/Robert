# Exigences et parcours

> Ce document décrit « Mon activité » : la réservation à l'avance et l'espace professionnel, livrés en version 0.2. La carte vivante, livrée en 0.3, est décrite dans [VISION_ROBERT_V2.md](VISION_ROBERT_V2.md) et [USER_JOURNEYS.md](USER_JOURNEYS.md). L'[état des fonctions](ETAT_DES_FONCTIONS.md) réunit les deux.

## Où en est le projet

Le dossier de phase 1 proposait de tester le service avec dix chauffeurs avant d'écrire du code. Le 23 décembre 2026, le porteur du projet a validé le plan et demandé de construire l'application tout de suite. La version 0.2.0 est donc celle qui servira au test terrain. Elle garde les réserves du dossier : rien ne prouve encore que les chauffeurs amèneront leurs clients, et les mesures qui permettront d'en juger sont dans l'application.

## Personnes visées

Ces profils servent à concevoir. Ils ne viennent pas d'entretiens et seront corrigés après ceux du test terrain.

**Karim, chauffeur en société, 46 ans.** Il a une trentaine de clients fidèles, qu'il gère au téléphone. Il perd une course par semaine faute d'être libre, fait ses factures le dimanche et ne sait pas ce que lui rapporte une heure de travail. Il veut garder ses clients et arrêter la paperasse.

**Sonia, chauffeuse indépendante depuis un an.** Peu de clients à elle, des journées remplies par les grandes applications, un revenu par course en baisse. Elle accepte volontiers les courses d'un confrère, à condition de connaître son net avant de répondre.

**Claire, cadre, 38 ans.** Elle prend un VTC deux à quatre fois par mois, toujours pour un horaire qui compte. Elle a trouvé un bon chauffeur et voudrait le retrouver en trois gestes, avec un prix qui ne bouge pas.

**Paul, 71 ans.** Son fils a réservé pour lui un trajet vers l'hôpital. Il n'installera rien. Il a besoin du nom, de la plaque et d'un numéro à appeler.

**La réception d'un hôtel.** Trois à dix courses par semaine pour ses clients, un interlocuteur unique et une facture par mois.

## Parcours

### Réserver avec son chauffeur

1. Le client ouvre « Réserver ». Son chauffeur attitré est déjà choisi, ses trajets habituels sont proposés.
2. Il indique départ, arrivée et heure. Le prix ferme s'affiche, avec son calcul.
3. Il envoie la demande. Le chauffeur a entre 10 et 60 minutes pour répondre, selon le temps qui reste avant le départ.
4. Le chauffeur accepte : le client voit son nom, sa voiture, sa plaque et son numéro.
5. S'il refuse ou ne répond pas, la demande passe à ses confrères, dans l'ordre qu'il a choisi, au même prix. Le client est prévenu.
6. Si personne n'est libre, l'équipe ROBERT reçoit la course. Elle trouve un chauffeur par téléphone ou commande un taxi et prend en charge l'écart, jusqu'à 20 €.

### Réserver sans compte, depuis la page d'un chauffeur

Le passager scanne le code affiché à bord ou touche un lien. Il réserve en donnant son prénom, son nom et son numéro. Il suit ensuite sa course par une adresse secrète. À sa première course, il rejoint la clientèle de ce chauffeur.

### Vivre la course

Le chauffeur enchaîne quatre gestes : je pars, je suis arrivé, le client est à bord, terminer. Le client voit la voiture approcher sur la carte, puis reçoit sa facture. L'attente commence à l'heure prévue, avec dix minutes offertes par défaut.

### Devenir chauffeur

Entreprise, véhicule et sept pièces. Une personne vérifie chaque pièce et motive chaque refus. Le chauffeur reçoit ensuite les demandes de ses clients, de ses confrères et, s'il le souhaite, du réseau.

### Échanger sans serveur

Dans le mode autonome, la demande et la réponse voyagent par SMS ou WhatsApp, sous la forme de liens. Chaque téléphone garde ses propres données.

## Couverture du brief

| Demande | Traitement dans la version 0.2.0 | Preuve |
|---|---|---|
| **Espace client** | | |
| Inscription, connexion, profil | Comptes particulier et entreprise, préférences à bord, adresses, export et suppression | `test_connected`, scénario « export puis suppression » |
| Réservation, géolocalisation, calcul du trajet | Position à la demande, recherche d'adresse et itinéraire de l'IGN | `test_links`, vérification hebdomadaire des services publics |
| Estimation du prix | Prix ferme et détail du calcul | Tests du moteur de prix |
| Suivi du chauffeur | Carte, temps d'approche, notifications, lien à partager à un proche | `test_whole_ride_seen_from_both_sides` |
| Historique | Trajets à venir et passés, factures | `test_screens` |
| Fidélité, missions, récompenses | Points, trois niveaux, sept avantages, neuf missions, défi collectif, cagnotte plafonnée | Scénarios « bon de fidélité » et « annulation » |
| Avantages écologiques | Bonus de 20 % en électrique, CO₂ évité avec la source du calcul, filtre à la réservation | Tests du moteur de fidélité |
| Informations touristiques | Lieux proches du trajet, tirés de Wikipédia, si le client l'accepte | Vérification hebdomadaire |
| Offres commerciales | Avantage d'un commerce proche de l'arrivée, payé à la visite, si le client l'accepte | Scénario « commerce » |
| Paiement | À bord ou par le lien de paiement du chauffeur, règlement sur facture avec un relevé mensuel pour les entreprises | Parcours complet jusqu'à la facture |
| Notifications | Dans l'application, et système en mode connecté | Essai de remise et d'oubli d'un appareil |
| **Espace chauffeur** | | |
| Inscription et vérification | Dossier de sept pièces, contrôle humain, blocage à l'échéance | Scénarios « dossier », « refus », « suspension » |
| Véhicule, disponibilité | Fiche véhicule, semaine type, congés, pause | Scénario « deux courses ne se chevauchent jamais » |
| Réception et gestion des courses | Net affiché avant la réponse, motif de l'attribution, relais, annulation | Scénarios « relais », « réseau », « retrait » |
| Navigation | Ouverture dans Plans, Waze ou Google Maps | Écran de course |
| Historique, revenus, statistiques | Mois en cours, part de chaque origine, revenu par heure mobilisée et par kilomètre | `test_screens` |
| Récompenses kilométriques | Remplacées par le plafond de commission et le droit d'apport, voir [BUSINESS_MODEL.md](BUSINESS_MODEL.md#récompenses-des-chauffeurs) | Scénarios « plafond » et « relais » |
| Gestion des avantages | Part de 1 € par visite chez un commerce partenaire | Scénario « commerce » |
| Services professionnels | Factures numérotées, export pour le comptable, échéances des pièces, justificatif de réservation | Scénario « justificatif » |
| Gestion du compte | Tarif, horaires, confrères, page publique, code à scanner, export de la clientèle | `test_screens` |
| **Deux espaces dans une application** | Une même personne passe d'un espace à l'autre depuis Compte. Couleurs chaudes côté client, froides côté chauffeur | Essai d'ouverture d'une course depuis une notification |
| **Outil interne** | Pilotage : dossiers, courses sans solution, signalements, commerces, fonctions à ouvrir ou fermer, exports, mesures du test | Scénario « pilotage » |

## Règles de gestion

| Sujet | Règle |
|---|---|
| Délai de réservation | 2 heures au moins, 30 jours au plus, 60 jours à partir du deuxième niveau de fidélité |
| Annulation par le client | Gratuite jusqu'à 4 heures avant le départ, et pendant 15 minutes après la réservation. Ensuite, 50 % du prix, versés au chauffeur |
| Absence du client | Signalable 15 minutes après l'heure prévue. 50 % du prix |
| Départ du chauffeur | Signalable dans les 3 heures qui précèdent la course |
| Agenda | Dix minutes gardées entre deux courses, en plus de l'approche estimée |
| Attribution | Chauffeur demandé, puis ses confrères dans son ordre, puis le réseau par tranche de 3 km, puis le plus longtemps sans course |
| Relais | Seulement si le client l'a accepté. Même prix |
| Position | Partagée du départ du chauffeur à la fin de la course, puis effacée |

## Demandes reportées ou écartées

| Demande | Décision | Raison |
|---|---|---|
| Course immédiate | Livrée en 0.3, portée par les retours ouverts | [ADR 0010](adr/0010-depart-immediat-sur-la-carte.md) |
| Anticipation de la demande par intelligence artificielle | Reportée | Pas assez de courses pour prévoir quoi que ce soit. L'application propose déjà les trajets habituels, par simple comptage |
| Challenges et statuts de chauffeur | Écartés | Ils poussent à rouler plus et ressemblent à un pouvoir de direction |
| Abonnement client | Reporté | Un client moyen n'y gagnerait pas le prix de l'abonnement |
| Publicité pendant le trajet | Remplacée | Un commerce paie une visite constatée, jamais un affichage |
| Paiement encaissé par ROBERT | Reporté | Demande un prestataire agréé et une décision juridique |
| Position en arrière-plan | Reportée | Demande l'application signée avec un compte développeur Apple. Voir [ROADMAP.md](ROADMAP.md) |

## Test terrain

Dix chauffeurs amènent leurs clients pendant huit semaines. Le projet continue si les sept mesures atteignent leur cible. Sous la moitié, il s'arrête ou change de modèle.

| Mesure | Cible |
|---|---:|
| Chauffeurs ayant amené au moins 8 clients | 6 sur 10 |
| Courses payées | 130 |
| Prix moyen payé | 40 € TTC |
| Demandes de relais qui trouvent un confrère | 80 % |
| Entreprises, hôtels ou cliniques actifs | 3 |
| Chauffeurs mieux payés à l'heure que sur leurs applications habituelles | Tous |
| Chauffeurs prêts à s'engager sur une formule | 5 |

L'espace Pilotage les calcule en continu. Les comptes et les courses fictifs en sont exclus.
