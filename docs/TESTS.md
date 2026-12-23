# Tests

## Ce qui est vérifié à chaque modification

| Niveau | Contenu | Où |
|---|---|---|
| Règles métier | Prix, commissions, agenda, attribution, fidélité, factures, liens échangés entre téléphones | `test/core/` |
| Parcours complets | Les mêmes scénarios sur le magasin en mémoire et sur PostgreSQL | `test/core/scenarios.ts` |
| Serveur | API, droits, limites, transactions simultanées, migrations, commandes, exemple de la documentation, 1 800 requêtes tordues | `test/server/` |
| Navigateurs | Deux téléphones qui échangent, mode connecté, coupures de réseau, tous les écrans | `test/e2e/` avec Chromium et WebKit, le moteur de Safari |
| iPhone simulé | Application installée, services réels, une course de la demande à la facture, réouverture, puis le site dans Safari | `test/ios/`, sur une machine Apple de GitHub |
| Déploiement | Image construite, HTTPS, sauvegarde puis restauration | `.github/workflows/controles.yml` |
| Sécurité | CodeQL, qui échoue à la première alerte, et bibliothèques vulnérables | `.github/workflows/securite.yml` et `controles.yml` |
| Services publics | IGN, OpenFreeMap et Wikipédia répondent sous la forme attendue | `test/live/`, chaque semaine |
| Vraie carte | Un trajet ouvert dans Chromium et WebKit, avec le vrai fond de carte | `test/live/carte.py`, chaque semaine |

## Résultats du 23 décembre 2026

Mesurés sur les machines de GitHub, sauf mention contraire.

| Niveau | Résultat |
|---|---|
| Règles métier et parcours en mémoire | 90 essais, tous réussis |
| Serveur et parcours sur PostgreSQL 17 | 57 essais, tous réussis, comme sur PostgreSQL 16 |
| Chromium | 17 parcours, tous réussis |
| WebKit | 16 parcours réussis, 1 ignoré : la coupure du réseau ne se simule qu'avec Chromium |
| Accessibilité | 36 écrans dans les deux thèmes, aucune anomalie aux règles automatiques WCAG 2.2 niveau AA |
| Texte agrandi deux fois, écran de 320 points | Aucun débordement |
| iPhone 17 Pro simulé, iOS 26.2 | 14 étapes, toutes réussies : services réels, une course de la demande à la facture, partage de fichiers, réouverture, texte agrandi, puis le site ouvert dans Safari. Captures dans la branche `screens` |
| Déploiement | Image construite, HTTPS, sauvegarde, puis restauration dans une base vide |
| Services publics | IGN, OpenFreeMap et Wikipédia répondent sous la forme attendue |
| Vraie carte | Affichée avec le trajet dans Chromium 153 et dans WebKit 26.6, le moteur de Safari, sous Linux |
| Bibliothèques et analyse du code | Aucune vulnérabilité connue, aucune alerte CodeQL |

**Charge.** Vingt appels simultanés sur une base de 200 chauffeurs, 3 000 clients et 20 000 courses, avec deux cœurs de processeur. La moitié des profils se lit en moins de 36 millisecondes, 95 % en moins de 77. Une réservation avec son chauffeur prend 105 millisecondes, 132 au pire dans 95 % des cas ; une recherche dans tout le réseau, 220 et 269. Les autres mesures sont dans [ARCHITECTURE.md](ARCHITECTURE.md).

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

## Ce qui n'est pas vérifié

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
node test/server/charge.ts                 # mesure de charge, une minute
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
| 6 | Faire une vraie course de quelques kilomètres, serveur connecté | Le client voit la voiture avancer |
| 7 | Ouvrir Waze pendant l'approche, puis revenir | Le suivi s'arrête, puis reprend. La carte est toujours là |
| 8 | Verrouiller le téléphone du client et accepter la course | La notification arrive |
| 9 | Imprimer la facture et la preuve de réservation | Toutes les mentions sont lisibles |
| 10 | Agrandir le texte dans les réglages de l'iPhone | Les écrans suivent, rien n'est coupé |
| 11 | Sauvegarder, effacer l'application, reprendre la sauvegarde | Les données sont de retour |
