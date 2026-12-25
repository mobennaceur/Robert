# Analyse des écarts

Relevé du 24 décembre 2026, sur la version 0.3.0 en ligne, puis sur le code de la version 0.4.0. La question posée était : qu'est-ce qu'un client ou un chauffeur trouve ici, et nulle part ailleurs ?

## Critique de la version 0.3.0

**Premier regard.** Une carte sombre, une question, « Où allez-vous ? ». Uber, Bolt et inDrive ouvrent sur la même scène. Les rubans des retours étaient la seule différence visible, et il fallait lire une phrase pour les comprendre.

| Constat | Gravité | Ce qui a été changé |
|---|---|---|
| Les propositions se comparent au prix et au délai, comme partout | Critique | Trois faits de plus sur chaque ligne : émissions, conduite, points. Un tri par prix, par émissions ou par conduite |
| Les émissions n'étaient qu'un nombre stocké, sans méthode ni écran sur la carte | Critique | Moteur de calcul, bilan de chaque trajet, tableau de bord, niveaux |
| Aucun bouton d'aide, aucune veille du trajet, partage réduit à un texte | Critique | Bouclier présent sur tous les écrans, veille du trajet, lien de suivi, dossiers |
| La conduite n'était pas mesurée | Critique | Score calculé sur la trace du téléphone, avec sa fourchette |
| Le chauffeur lisait son net, sans ses charges ni ses cotisations | Critique | Ce qui reste par heure et par kilomètre, une fois tout payé |
| Les points et missions étaient cachés dans « Mon activité » | Modérée | Cinq piliers accessibles d'un pouce, au bas de la carte |
| La suggestion de secteur montrait un nombre de recherches | Modérée | Un conseil chiffré, argumenté, puis jugé sur l'attente constatée |

**Ce qui tenait et reste.** La carte plein écran, le panneau unique au bord en ruban, les chiffres dessinés comme le monogramme, les quatre situations d'un client comptées séparément, l'annonce claire de la simulation.

**Accessibilité.** Contrastes, tailles de cibles et textes doublés sont vérifiés par `test_live_screens.py` sur les nouveaux écrans, de jour et de nuit.

## Demandé, existant, manquant

« Existant » décrit la version 0.3.0. « Développé » décrit le code d'aujourd'hui. L'état exact de chaque fonction est dans [ETAT_DES_FONCTIONS.md](ETAT_DES_FONCTIONS.md).

### Green

| Demandé | Existant | Développé | Comment l'éprouver |
|---|---|---|---|
| CO₂ par course selon distance, véhicule, énergie, consommation, passagers | Un nombre, sans méthode | Distance avec client et à vide, consommation mesurée, homologuée ou de catégorie, facteurs réglementaires, passagers | `test/core/pillars.test.ts`, bilan d'un trajet dans l'application |
| Direct et amont séparés ; estimé, évité et mesuré jamais mélangés | Non | Trois natures de chiffres, trois présentations | Écran « Voir le calcul » |
| Tableau de bord du chauffeur : trajet, semaine, mois, cumul, véhicule, rang | Non | `green.driver` et son écran | Onglet Green du chauffeur |
| Niveaux objectifs, non achetables | Non | Starter, Silver, Gold, Elite, critères affichés un par un | Même écran |
| Historique, défi collectif, objectifs du client | Missions cachées | `green.client`, défi du mois, missions sur la carte | Onglet Green du client |
| Bilans par chauffeur, véhicule, période, énergie, plateforme, entreprise | Non | `green.report`, `ops.green`, export CSV, écran « Bilan » des comptes entreprise | « Mon activité », essai fictif, Hôtel des Rives |

### Safe

| Demandé | Existant | Développé | Comment l'éprouver |
|---|---|---|---|
| Partage avec un proche par lien sécurisé, SMS ou WhatsApp | Texte à copier | Lien chiffré suivi en direct sur une page dédiée, sans compte | Ouvrir le lien sur un autre téléphone pendant un trajet |
| SOS pendant toute la course | Non | Bouclier permanent, appui long, numéros officiels, textes prêts, code d'arrêt et code sous contrainte | Bouclier en haut de l'écran |
| Détection d'anomalies, vérification avant alerte | Non | Cinq situations, une question, un rappel, puis le proche | Onglet Safe à bord, « Éprouver la veille » |
| Route prévue et écart visibles | Route seule | Fil du trajet, deux tracés sur la carte, kilomètres ajoutés | Provoquer un détour |
| Le suivi continue si le téléphone du chauffeur s'éteint | Non | À bord, celui du passager prend le relais au bout de quinze secondes | Onglet Safe à bord, « Le téléphone du chauffeur s'éteint » |
| Protection du chauffeur | Non | Mêmes outils, faits sur le compte du client, mise à l'écart | Demande côté chauffeur |
| Incidents : catégories, suivi, pièces, procédures | Signalement simple | Onze catégories, étapes écrites, échanges, pièces, mise à l'écart | Onglet Safe, « Déclarer un incident » |

### Driver Score

| Demandé | Existant | Développé | Comment l'éprouver |
|---|---|---|---|
| Score sur 100 depuis le GPS et les capteurs | Non | Position et capteur de mouvement enregistrés en service, analysés dans le téléphone ; seuls les événements en sortent | `test/core/drive.test.ts`, une course simulée, ou une vraie sur un serveur |
| Limites de mesure et incertitude | Non | Fourchette, conduite provisoire sous 100 km, secondes imprécises écartées | Onglet Score |
| Limitations fiables, jamais une supposition | Non | Port `SpeedLimits`, valeurs « documentée » et « supposée » | Rues sans valeur sûre dans la simulation |
| Freinage d'urgence épargné | Non | Un freinage isolé est gardé en mémoire et ne compte pas | `drive.test.ts` |
| Classes, évolution, forces, conseils, contestation | Non | Quatre classes, huit semaines, conseil chiffré, contestation à effet immédiat | Onglet Score, « Contester » |
| Aucune sanction automatique | Sans objet | Aucune règle ne lit le score pour retirer une course | [DRIVER_SCORING_METHODOLOGY.md](DRIVER_SCORING_METHODOLOGY.md) |

### Driver Life

| Demandé | Existant | Développé | Comment l'éprouver |
|---|---|---|---|
| Rentabilité réelle | Net après commission | Prélèvements, énergie, entretien, charges, cotisations, à vide | Onglet Life |
| Utile même sans course | Rien | Comparaison des plateformes à coûts égaux, bornes libres, prix des carburants, fins de spectacles, rappels d'échéances | Onglet Life, « Ce que laisse chaque plateforme, par heure » |
| Positionnement argumenté | Secteur le plus demandé | Gain par heure comparé à rester, raisons, bilan des conseils suivis | Chauffeur en ligne, « Y aller » |
| Dépenses, documents, échéances, entretien, carnet | Documents seuls | Tout, avec export du carnet | Onglet Life |
| Avantages partenaires | Commerces | Offres signées seulement, achats groupés | Onglet Life, « Avantages » |

### Rewards

| Demandé | Existant | Développé | Comment l'éprouver |
|---|---|---|---|
| Points pour distance, écologie, conduite, fidélité, participation, qualité de service, sécurité | Kilomètres du client | Même moteur pour client et chauffeur, raisons détaillées. Ponctualité et vigilance se lisent dans l'horaire de la course | Onglet Rewards après un trajet |
| Portefeuille, historique, niveaux, missions | Page « Mon activité » | Sur la carte | Onglet Rewards |
| Points distincts de l'argent, coût et financement calculés | Cagnotte | Cagnotte affichée, avantage remis seulement s'il est couvert, équilibre calculé sur un mois et vérifié par un essai | « Qui paie, et comment on gagne », pilotage |

## Ce qui reste à faire, et pourquoi

| Manque | Raison | Ce qui est prêt |
|---|---|---|
| Limitations de vitesse réelles | Une machine à installer, avec les données d'OpenStreetMap | Adaptateur Valhalla, essayé sur un serveur public ; une adresse à donner dans `ROBERT_LIMITS_URL` |
| Note de conduite éprouvée sur route | Aucun trajet sur un vrai téléphone | Protocole de validation dans [DRIVER_SCORING_METHODOLOGY.md](DRIVER_SCORING_METHODOLOGY.md) |
| Envoi automatique d'un SMS | Contrat avec un prestataire | Port `SmsPort`, messages préparés, envoi par le téléphone de la personne |
| Équipe d'astreinte pour les alertes et les dossiers | Recrutement et procédure | File des dossiers dans le pilotage, délais visés |
| Suivi écran éteint avant la montée à bord | iOS suspend une application web | Relais du passager à bord ; analyse et textes indépendants de l'interface |
| Contrats partenaires | Aucun signé | Rien ne s'affiche sans contrat |
| Spectacles et trains dans le conseil de position | L'agenda de la Ville de Paris ne donne pas l'affluence ; la SNCF demande une clé | Les fins de spectacles s'affichent ; le moteur de conseil accepte déjà ces événements |
