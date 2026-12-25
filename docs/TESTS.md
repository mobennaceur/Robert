# Tests

## Ce qui est vérifié à chaque modification

| Niveau | Contenu | Où |
|---|---|---|
| Règles métier | Prix, commissions, agenda, attribution, factures, liens échangés entre téléphones ; calcul carbone, conduite, veille du trajet, rentabilité, points et leur financement | `test/core/` |
| Temps réel | États, visibilité, prix des retours, messages malformés, coupures, simulation, chiffrement du salon | `test/core/{live,host,simulation,room}.test.ts` |
| Parcours complets | Les mêmes scénarios sur le magasin en mémoire et sur PostgreSQL | `test/core/scenarios.ts` |
| Serveur | API, droits, limites, transactions simultanées, migrations, commandes, exemple de la documentation, 1 800 requêtes tordues ; une course entière par WebSocket, jusqu'à la facture | `test/server/` |
| Navigateurs | Carte du client et du chauffeur, cinq parcours de bout en bout pour les piliers, deux comptes sur un serveur, salon chiffré, mode connecté, coupures de réseau, passage d'une version à la suivante, tous les écrans | `test/e2e/` avec Chromium et WebKit, le moteur de Safari |
| iPhone simulé | Application installée : une course sur la carte de chaque côté, chaque pilier ouvert, une réservation jusqu'à la facture, réouverture, texte agrandi, puis le site dans Safari | `test/ios/`, sur une machine Apple de GitHub |
| Déploiement | Image construite, HTTPS, sauvegarde puis restauration | `.github/workflows/controles.yml` |
| Sécurité | CodeQL, qui échoue à la première alerte, et bibliothèques vulnérables | `.github/workflows/securite.yml` et `controles.yml` |
| Services publics | IGN, Photon, OSRM, Valhalla, OpenFreeMap, Wikipédia, bornes Belib', prix des carburants, « Que faire à Paris » et les relais du salon répondent sous la forme attendue | `test/live/`, chaque semaine |
| Vraie carte | L'accueil, de jour et de nuit, et un trajet, dans Chromium et WebKit, avec le vrai fond de carte | `test/live/carte.py`, chaque semaine |

## Résultats du 25 décembre 2026, version 0.4.1

Mesurés sur les machines de GitHub, sauf mention contraire.

| Niveau | Résultat |
|---|---|
| Règles métier, piliers, moteur temps réel, parcours en mémoire | 226 essais, tous réussis |
| Serveur sur PostgreSQL 17, dont la liaison de la carte par WebSocket | 81 essais, tous réussis |
| Chromium | 40 essais, tous réussis |
| WebKit, le moteur de Safari | 39 essais réussis. Un essai est ignoré : la coupure du réseau ne se simule qu'avec Chromium |
| Accessibilité de « Mon activité » | 37 écrans dans les deux thèmes, aucune anomalie aux règles automatiques WCAG 2.2 niveau AA |
| Accessibilité de la carte | 25 écrans du client et 20 du chauffeur, de jour, de nuit, sur un écran de 320 points et avec un texte agrandi deux fois. Aucune anomalie, aucun débordement, et un contraste mesuré aussi sur les dégradés |
| Services publics | 19 contrôles réussis : adresses, itinéraires, limitations de vitesse, bornes, carburants, spectacles, carte. Trois relais publics sur quatre transmettent un message |
| Vraie carte, dans Chromium et WebKit | Accueil et propositions affichés de jour et de nuit sur le fond en ligne |
| Déploiement | Image construite, HTTPS, sauvegarde, puis restauration dans une base vide avec ses deux migrations |
| Bibliothèques et analyse du code | Aucune vulnérabilité connue, aucune alerte CodeQL |
| iPhone 17 Pro simulé, iOS 26.2 | 22 étapes, toutes réussies : une course de chaque côté, les cinq piliers, une réservation jusqu'à la facture, le texte agrandi, puis le site dans Safari. Chaque photo est comparée à la précédente : l'écran a toujours suivi l'application |

### Les sept démonstrations

Chacune se joue de bout en bout : dans le noyau (`test/core/town.test.ts`), puis par les gestes d'une personne dans le navigateur (`test/e2e/test_pillars.py`).

| Démonstration | Ce que l'essai vérifie |
|---|---|
| Un trajet électrique | « Plus propre » choisit une voiture sans échappement, et la course va jusqu'à la porte |
| Le calcul des émissions | Le reçu montre chaque étape et ses facteurs ; le même bilan est enregistré avec la course |
| L'attribution de points écologiques | Le solde monte des points annoncés, avec le détail de leurs raisons |
| L'évolution du score de conduite | La conduite de la course est mesurée puis notée ; un événement contesté cesse de compter |
| Une alerte de sécurité | Un arrêt trop long pose une question aux deux personnes. Sans réponse, le lien du proche l'écrit. L'alerte part d'un appui long, le proche y répond, un code la referme |
| Le partage d'un trajet | Un second téléphone suit la voiture par le lien, reçoit l'alerte et y répond. Coupé, le lien d'un vrai serveur ne rend plus rien |
| Les avantages du chauffeur | Un avantage payé par la cagnotte rejoint ses revenus |

### Charge du temps réel

Mesurée avec `test/server/charge-live.ts`, sur la version 0.4.0 et ses cinq piliers : un serveur dans son propre processus, et des milliers de téléphones qui parlent le protocole de l'application. Un quart sont des chauffeurs qui roulent, les autres des clients. Des recherches, des demandes et des courses entières se déroulent pendant la mesure. La base est remplacée par une attente de 3 ms. La machine a deux cœurs, partagés entre le serveur et les faux téléphones.

| Téléphones reliés | Réponse à un ordre, 95 % sous | Battement du monde, 95 % sous | Processeur | Mémoire | Données reçues par téléphone |
|---:|---:|---:|---:|---:|---:|
| 500 | 12 ms | 14 ms | 2 % | 160 Mo | 79 Ko par minute |
| 2 000 | 61 ms | 67 ms | 7 % | 209 Mo | 118 Ko par minute |
| 5 000 | 156 ms | 178 ms | 18 % | 318 Mo | 130 Ko par minute |
| 9 000 | 580 ms | 640 ms | 52 % | 579 Mo | 154 Ko par minute |

Aucune connexion perdue. À 9 000 téléphones, la version 0.3.0 répondait sous 318 ms avec un tiers du processeur : la veille du trajet, les faits de chaque proposition et les points ont un coût, sans effet sensible jusqu'à 5 000. Le processeur est compté pour un cœur. Tous ces téléphones sont dans Paris : c'est le cas le plus dense.

Avant réglage, la même mesure donnait à 2 000 téléphones un battement de 198 ms et 1 Mo par minute et par téléphone. Trois changements expliquent l'écart : ranger les personnes par cases, écrire les positions en deux nombres, envoyer la ville par tiers.

**Ce que la mesure ne dit pas.** Le réseau mobile, la base de données sous cette charge et une journée entière de fonctionnement n'ont pas été mesurés.

### Charge de « Mon activité »

Vingt appels simultanés sur une base de 200 chauffeurs, 3 000 clients et 20 000 courses, avec deux cœurs de processeur. La moitié des profils se lit en moins de 36 millisecondes, 95 % en moins de 77. Une réservation avec son chauffeur prend 105 millisecondes, 132 au pire dans 95 % des cas ; une recherche dans tout le réseau, 220 et 269. Les autres mesures sont dans [ARCHITECTURE.md](ARCHITECTURE.md).

## Ce que les essais ont trouvé

Ces défauts existaient dans le code et ne se voyaient pas à la lecture. Chacun a maintenant un essai qui empêche son retour.

| Défaut | Trouvé par |
|---|---|
| La recherche d'adresse s'ouvrait derrière le clavier de l'iPhone | iPhone simulé |
| Le chauffeur ne retrouvait plus une demande qu'il venait de refuser par lien, donc ne pouvait pas envoyer sa réponse | Navigateurs |
| Sous forte charge, une réservation sur trois échouait | Mesure de charge |
| Après la suppression d'un compte, le nom restait dans des avis envoyés à d'autres personnes | Recherche de traces dans toutes les tables |
| Avec un texte deux fois plus grand, le ruban de réservation se superposait | Navigateurs |
| La légende de la carte était illisible la nuit dans Safari | Contrôle d'accessibilité avec WebKit |
| Un emoji coupé en deux par une limite de longueur provoquait une erreur interne | Requêtes tordues |
| Les codes présentés aux commerces favorisaient très légèrement certains chiffres | CodeQL |
| Une recherche d'adresse en échec ne laissait aucune explication à l'écran | iPhone simulé |
| Dans Safari 26, les feuilles qui s'ouvrent en bas de l'écran ne montraient que leur titre | iPhone simulé, dans Safari |
| Au retour d'un guidage, la carte pouvait rester vide : le téléphone avait repris sa mémoire graphique | iPhone simulé |
| Dans WebKit, le trajet disparaissait à l'arrivée du fond de carte : le moteur garde à l'écran l'avant-dernière image | Vraie carte sous WebKit, capture regardée ; un essai mesure maintenant le tracé sur la capture |
| Le soir, la course fictive de l'essai occupait le chauffeur à l'heure du trajet proposé au client | Parcours complet joué à 19 heures ; il l'est maintenant pour chaque heure du jour |
| Un signal perdu pendant une veille n'était jamais rattrapé | Relecture, puis essai de coupure du serveur |
| Un chauffeur qui venait de se connecter apparaissait à sa position du moment, sans les 20 secondes de retard annoncées | Relecture pendant la mesure de charge |
| Juste après une dépose, la voiture se montrait devant l'adresse du client | Même relecture ; un voile de trois minutes la cache |
| À 2 000 téléphones, chacun recevait 1 Mo par minute | Mesure de charge |
| Le service d'adresses de l'IGN n'a pas répondu, et la recherche avec lui | iPhone simulé ; un second service prend maintenant le relais |
| Sans accélération graphique, les rues étaient dessinées deux fois trop grandes sous les rubans | Parcours joué sans WebGL |
| Sur un téléphone lent, les premières lettres d'une destination pouvaient s'effacer | WebKit |
| Le ruban d'une course dépassait derrière la voiture : la perspective faussait les longueurs | Captures regardées une à une |
| La carte ignorait la taille de texte de l'iPhone | iPhone simulé |
| Sur iPhone, le sol de la carte de secours virait au noir en cours d'usage | iPhone simulé, captures regardées |
| Une étiquette neuve passait un instant par le coin de l'écran, sur la marque | Contrôle d'accessibilité |
| Au retour de « Choisir sur la carte », un téléphone lent restait collé à la rue et n'affichait plus aucun retour | Navigateurs, sur une machine lente |
| Un téléphone qui avait déjà ouvert l'application affichait encore l'ancienne version | Mise à jour rejouée depuis la vraie version 0.2.0 |
| Sur un vrai serveur, la liaison de la carte refusait les opérations des cinq piliers : elles ne fonctionnaient qu'en simulation | Deux comptes sur un serveur |
| « Couper » arrêtait l'affichage du partage, et le lien du proche restait ouvert | Même essai : le lien coupé est relu directement sur le serveur |
| La veille redemandait sans fin si un détour déjà accepté était normal | Navigateurs, puis douze villes simulées |
| Un lien de suivi forgé pouvait faire appeler à la page du proche un serveur choisi par son auteur | CodeQL ; le lien ne porte plus aucune adresse de serveur |
| Dans WebKit, une conduite réelle n'était jamais notée : l'heure de chaque position arrivait multipliée par mille | Deux comptes sur un serveur, sous WebKit |
| Le bilan d'une course différait de trois grammes entre l'écran et la base | Comparaison du reçu et de la base |
| Les messages et les pièces d'un dossier d'incident survivaient à la suppression du compte | Recherche de traces dans toutes les tables |
| Le programme de points, équilibré sur une course, ne l'était plus sur un mois ; un chauffeur atteignait le dernier niveau en quelques semaines | Calcul du programme sur un mois entier |
| Dans l'application installée depuis l'App Store, un lien à envoyer désignait le téléphone au lieu du site | Relecture |
| « Plus propre » rangeait une voiture à 88 g devant une autre à 80 g : le prix et l'attente entraient dans le calcul sans être annoncés | Version en ligne parcourue à la main ; sur 32 recherches simulées, 19 étaient dans ce cas |
| Quand aucun relais ne répondait, l'écran de partage montrait quand même le suivi en direct, que personne n'aurait vu | Version en ligne parcourue à la main ; l'écran montre maintenant le message qui part, et propose de réessayer |
| De jour, le bouton « Je suis en danger » portait un texte brun sur fond rouge, presque illisible ; « Je suis à bord » manquait aussi de contraste | Captures regardées ; axe ne juge pas un texte sur un dégradé, un contrôle le mesure maintenant sur chaque écran |
| Sur un appareil sans dessin accéléré, la carte pouvait se vider à bord : des images en retard éloignaient la vue de la voiture | Version en ligne parcourue à la main ; un essai rejoue maintenant ces retards |
| Sur un téléphone lent, la carte dessinait sans relâche et le reste attendait derrière elle. Processeur freiné six fois, l'interface passe de 5 à 30 images par seconde environ | iPhone simulé : des photos montraient encore l'écran précédent |
| Avec un texte agrandi, la mesure du panneau changeait la taille qu'elle mesurait | iPhone simulé |
| Avec ce même texte, un panneau bien rempli passait sous l'en-tête et repoussait le bouton principal hors de l'écran | iPhone simulé, captures regardées ; un contrôle le vérifie sur chaque écran |
| Le récit de route racontait à un passager l'accident survenu près de son trajet | iPhone simulé, captures regardées ; une règle écarte ces articles, et le contrôle hebdomadaire la vérifie sur trois lieux de Paris |
| Ce récit s'arrêtait après les premières rues, et présentait une station ou une place sans histoire | Course jouée sur la version en ligne, avec les vrais articles |
| Une voiture choisie à 1,3 kg de CO₂e en annonçait 1,2 pendant l'approche : la distance à vide était recalculée | Même course |
| Dans « Mon activité », la carte restait absente quand le réseau revenait juste avant que la panne soit constatée | WebKit, sur une machine lente |

## Ce qui n'est pas vérifié

- **Le salon entre deux vrais téléphones.** Il fonctionne entre deux navigateurs avec un relais local, et deux relais publics répondent depuis GitHub. Un réseau d'entreprise peut les bloquer.
- **Aucun iPhone réel.** L'essai se fait sur un simulateur d'Apple, avec le même moteur Safari. La réception des notifications, la qualité du GPS dans une voiture et l'autonomie restent à constater sur un vrai téléphone.
- **Le fond de carte sur un iPhone.** Il s'affiche dans WebKit sous Linux. Les machines Apple de GitHub, elles, n'ont qu'une puce graphique virtuelle : Safari y perd le dessin accéléré même pour un simple triangle. Si la carte manque sur un vrai téléphone, le tracé du trajet reste affiché. C'est le premier point à regarder.
- **Aucun utilisateur réel.** Personne d'extérieur n'a encore réservé ni conduit avec cette application.
- **L'envoi vers TestFlight**, faute de compte Apple Developer.
- **La lecture avec VoiceOver** par une personne qui l'utilise tous les jours.
- **La résistance à une attaque.** Aucun test d'intrusion n'a été fait.
- **Les durées de trajet.** Les coefficients de circulation sont des hypothèses.

## Lancer les essais

```bash
npm test                                   # règles et parcours, en deux secondes

export TEST_DATABASE_URL=postgres://robert@127.0.0.1:5432/postgres
npm run test:server                        # demande PostgreSQL, crée et supprime ses propres bases

npm run build
pip install -r test/e2e/requirements.txt && python -m playwright install chromium webkit
python -m unittest discover -v -s test/e2e # captures dans test/e2e/out
ROBERT_BROWSER=webkit python -m unittest discover -v -s test/e2e

node --test "test/live/*.test.ts"          # appelle les vrais services publics
python test/live/carte.py build/carte      # ouvre un trajet sur la vraie carte
node test/server/charge.ts                 # charge de « Mon activité », une minute
node test/server/charge-live.ts 5000 30    # charge du temps réel : téléphones, secondes
```

L'essai sur iPhone simulé demande un Mac avec Xcode : `npm run ios`, puis les commandes de `.github/workflows/iphone.yml`. Sans Mac, poussez la branche `essai` : GitHub lance tous les contrôles sans rien publier, et range les captures dans la branche `screens`.

## Recette avant le test terrain

À faire une fois, sur de vrais iPhones, par deux personnes. Le parcours est celui d'[INSTALL.md](INSTALL.md).

| N° | Action | Résultat attendu |
|---:|---|---|
| 1 | Installer depuis Safari et ouvrir l'icône | Plein écran, sans barre d'adresse |
| 2 | Couper le réseau et rouvrir | L'application s'ouvre et le dit |
| 3 | Réserver par lien entre les deux téléphones | Le chauffeur voit la demande, le client la réponse |
| 4 | Scanner le code du chauffeur avec un téléphone Android | La page de réservation s'ouvre |
| 5 | Ouvrir un trajet | Le fond de carte apparaît sous le tracé |
| 6 | Ouvrir un salon entre deux iPhones, l'un client, l'autre chauffeur | Le chauffeur apparaît après 20 secondes, la demande arrive, les deux signaux sont identiques |
| 7 | Faire une vraie course de quelques kilomètres, serveur connecté | Le client voit la voiture avancer, la facture est produite |
| 8 | Ouvrir Waze pendant l'approche, puis revenir | Le suivi s'arrête, puis reprend. La carte est toujours là |
| 9 | Verrouiller le téléphone du client et accepter la course | La notification arrive |
| 10 | Imprimer la facture et la preuve de réservation | Toutes les mentions sont lisibles |
| 11 | Agrandir le texte dans les réglages de l'iPhone | Les écrans suivent, rien n'est coupé |
| 12 | Sauvegarder, effacer l'application, reprendre la sauvegarde | Les données sont de retour |
