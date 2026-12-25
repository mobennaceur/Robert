# ROBERT

Un service de VTC où chaque trajet se compare sur trois critères : son prix, ses émissions et la conduite du chauffeur. Le passager est accompagné pendant la course, et le chauffeur sait ce qu'il lui reste une fois tout payé.

| Pilier | Ce qu'il apporte | Document |
|---|---|---|
| **Green** | Le bilan carbone de chaque course, avec son calcul, et des niveaux qui ne s'achètent pas | [ROBERT_GREEN](docs/ROBERT_GREEN.md) |
| **Safe** | Une veille du trajet qui pose une question avant d'alerter, et un lien de suivi chiffré pour un proche | [ROBERT_SAFE](docs/ROBERT_SAFE.md) |
| **Driver Score** | Une conduite mesurée dans le téléphone, avec sa marge d'erreur, sans effet sur l'accès aux courses | [DRIVER_SCORE](docs/DRIVER_SCORE.md) |
| **Driver Life** | Le revenu par heure une fois tout payé, plateforme par plateforme, un conseil de position qui rend des comptes, les échéances | [DRIVER_LIFE](docs/DRIVER_LIFE.md) |
| **Rewards** | Des points pour le client et le chauffeur, financés avant d'être remis | [REWARDS_ENGINE](docs/REWARDS_ENGINE.md) |

Les retours à vide des chauffeurs restent visibles sur la carte : un client qui va dans le même sens monte pour environ 30 % de moins.

ROBERT est un nom de travail ; il est écrit à un seul endroit, `core/name.ts`.

<p>
<img src="docs/images/carte.webp" width="200" alt="Accueil : la carte de nuit, les retours à vide en rubans, et une question, où allez-vous">
<img src="docs/images/propositions.webp" width="200" alt="Trois propositions rangées par émissions, avec prix, conduite et points de chacune">
<img src="docs/images/a-bord.webp" width="200" alt="À bord : heure d'arrivée, trajet suivi, une proche qui regarde, et un bouton si ça ne va pas">
<img src="docs/images/safe.webp" width="200" alt="Demander de l'aide : danger par appui long, malaise signalé en silence, numéros d'urgence">
<img src="docs/images/green.webp" width="200" alt="Bilan carbone d'un trajet, ligne par ligne, avec sa marge d'erreur">
<img src="docs/images/life.webp" width="200" alt="Driver Life : ce qu'il reste au chauffeur par heure une fois tout payé">
<img src="docs/images/score.webp" width="200" alt="Driver Score : la note, sa fourchette, un conseil et son évolution">
<img src="docs/images/rewards.webp" width="200" alt="Rewards : points, niveau et missions du mois d'une cliente">
</p>

*Ville de simulation, dans un navigateur au format d'un iPhone. Le fond de carte est ici le plan de secours, dessiné par l'application.*

## Ouvrir l'application

1. Dans Safari, sur iPhone : **https://mobennaceur.github.io/Robert/**
2. La carte montre une ville de simulation, signalée par l'étiquette rayée. Choisissez une destination, triez par émissions ou par conduite, et suivez votre voiture.
3. À bord, l'onglet **Safe** permet de provoquer un détour, un arrêt long ou une perte de réseau.
4. Touchez **Simulation** pour passer côté chauffeur, ou pour **essayer avec de vrais téléphones** en photographiant un code.

L'installation sur l'écran d'accueil et les essais guidés sont dans [docs/INSTALL.md](docs/INSTALL.md).

## Ce qui fonctionne, et où

| | Simulation | Salon d'essai | Votre serveur |
|---|---|---|---|
| Personnes | Virtuelles | De vrais téléphones, avec un prénom | Comptes, chauffeurs au dossier vérifié |
| Positions | Calculées sur les vraies rues de Paris | Réelles | Réelles |
| Course de la demande à la porte | Oui | Oui | Oui, jusqu'à la facture |
| Les cinq piliers | Oui, avec un passé fictif | Oui, à partir de zéro | Oui, dans PostgreSQL |
| Ce qu'il faut | Rien | Deux téléphones, un relais public | Une petite machine, voir [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |

Les trois exécutent le même moteur. Chaque fonction est classée dans l'[état des fonctions](docs/ETAT_DES_FONCTIONS.md) : opérationnelle, partielle, simulation, maquette ou API externe.

**« Mon activité »** réunit ce qui ne sert pas à bouger maintenant : réservation à l'avance, agenda, clientèle, tarif, factures, dossier, pilotage. On y accède par le visage en haut à droite. Elle fonctionne aussi sans serveur, avec les données dans le téléphone.

## Où se trouve quoi

```
core/      règles métier, contrat des opérations, aucune dépendance
core/live/ moteur temps réel : monde, visibilité, protocole, simulation, salon
core/green, safe, drive, life, rewards   les moteurs des cinq piliers, sans base ni réseau
core/local/ la plateforme entière en mémoire, pour la simulation et le salon
web/live/  la carte : écrans, éléments, calque des rubans, liaison
web/live/near/   la page du proche qui suit une course
web/       « Mon activité » et ce que les deux pages partagent
server/    API HTTP, WebSocket, PostgreSQL, notifications
ios/       projet Xcode qui livre la même application dans un paquet iPhone
design/    jetons de couleur, de texte et d'espacement
test/      règles, serveur, navigateurs, iPhone simulé, services publics
tools/     construction, documentation tirée du code, projet Xcode
docs/      documentation et décisions
```

## Travailler sur le code

Il faut Node.js 22.18 ou plus récent.

```bash
npm ci
npm test              # règles métier, sans base ni réseau
npm run build         # produit dist/web et dist/ios
npm run lint
npm run typecheck
```

Les essais du serveur et des navigateurs demandent PostgreSQL et Playwright. Tout est décrit dans [docs/TESTS.md](docs/TESTS.md).

**Branches et versions.** `main` reste publiable à tout moment. Une évolution se fait sur `feat/`, `fix/` ou `docs/`, puis passe par une demande de fusion que les contrôles valident. Les commits suivent [Conventional Commits](https://www.conventionalcommits.org/fr/), les versions [SemVer](https://semver.org/lang/fr/). Pour publier : mettre à jour `package.json` et `CHANGELOG.md`, puis lancer « Version » dans l'onglet Actions, qui pose l'étiquette.

## Documentation

| Produit | Technique | Exploitation |
|---|---|---|
| [Analyse des écarts](docs/GAP_ANALYSIS.md) | [Calcul carbone](docs/CARBON_CALCULATION.md) | [Protection des personnes](docs/SAFETY_ARCHITECTURE.md) |
| [Vision](docs/VISION_ROBERT_V2.md) | [Méthode de la note de conduite](docs/DRIVER_SCORING_METHODOLOGY.md) | [Récompenses](docs/REWARDS_ENGINE.md) |
| | [Temps réel](docs/REALTIME_ARCHITECTURE.md) | [Installer et essayer](docs/INSTALL.md) |
| [Parcours](docs/USER_JOURNEYS.md) | [Architecture](docs/ARCHITECTURE.md) | [Déployer un serveur](docs/DEPLOYMENT.md) |
| [Stratégie d'expérience](docs/UX_STRATEGY.md) | [Base de données](docs/DATABASE.md) | [Sécurité](docs/SECURITY.md) |
| [État des fonctions](docs/ETAT_DES_FONCTIONS.md) | [API](docs/API.md) | [Tests et résultats](docs/TESTS.md) |
| [Modèle économique](docs/BUSINESS_MODEL.md) | [Design system](docs/DESIGN_SYSTEM.md) | [Conformité](docs/COMPLIANCE.md) |
| [Feuille de route](docs/ROADMAP.md) | [Décisions](docs/DECISIONS.md) | [Journal des versions](CHANGELOG.md) |
| [Audit de la version 0.2](docs/AUDIT_VERSION_ACTUELLE.md) | [Exigences de « Mon activité »](docs/PRODUCT_REQUIREMENTS.md) | [Marché](docs/MARKET_ANALYSIS.md) |

## Limites de cette version

- Aucun argent ne passe par ROBERT. Le client paie son chauffeur à bord ou par le lien de paiement de celui-ci ; les prélèvements sont calculés pour information.
- Aucune équipe ne répond aux alertes ni aux dossiers. L'application met les numéros officiels sous le doigt et prévient les proches.
- La vitesse n'est comparée à la limitation que dans la simulation, ou avec un serveur de limitations à installer. La mesure de la conduite n'a pas encore été essayée sur un vrai téléphone en voiture.
- La position du chauffeur n'est partagée que si l'application reste à l'écran. Un iPhone suspend une application web dès qu'une autre passe devant, un guidage par exemple. À bord, le téléphone du passager prend le relais ; à l'approche, le client lit l'âge de la dernière position.
- Avant une réservation, la loi française interdit de montrer à la fois où se trouve un VTC et s'il est disponible. La carte montre donc des voitures en différé et sans nom ; la disponibilité n'apparaît que dans les propositions.
- Le salon d'essai passe par un relais public, sans garantie de service. Il n'a pas encore été essayé entre deux vrais iPhones.
- Les coefficients de circulation et les règles économiques sont des hypothèses. Le test terrain doit les confirmer.
- L'exploitation commerciale demande des démarches juridiques, listées dans [docs/COMPLIANCE.md](docs/COMPLIANCE.md).

## Droits

Code non publié sous licence libre : tous droits réservés à son auteur. Les bibliothèques utilisées et leurs licences sont livrées avec l'application, dans `licences.txt`.
