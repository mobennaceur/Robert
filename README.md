# ROBERT

Réseau de chauffeurs VTC qui possèdent leur clientèle. Un client réserve son chauffeur à l'avance, au prix annoncé. Si ce chauffeur n'est pas libre, un confrère qu'il a choisi prend la course au même prix, et celui qui a amené le client touche un droit d'apport.

Une seule application, trois espaces : client, chauffeur, pilotage. ROBERT est un nom de travail ; il est écrit à un seul endroit, `core/name.ts`.

<p>
<img src="docs/images/accueil.webp" width="156" alt="Accueil : je voyage, je conduis, ou essai avec des données fictives">
<img src="docs/images/reserver.webp" width="156" alt="Réservation : départ, arrivée, heure et chauffeur sur un ruban, prix ferme de 58,50 euros">
<img src="docs/images/suivi.webp" width="156" alt="Trajet confirmé : le tracé sur la carte, le chauffeur et sa voiture">
<img src="docs/images/demandes.webp" width="156" alt="Demandes reçues par le chauffeur, avec son revenu net">
<img src="docs/images/revenus.webp" width="156" alt="Revenus du mois, nets de prélèvement">
<img src="docs/images/agenda-jour.webp" width="156" alt="Agenda du chauffeur, en thème jour">
</p>

*Captures d'un iPhone 17 Pro simulé, avec les données fictives de l'essai. Celle de la carte vient de WebKit, le moteur de Safari, sous Linux.*

## Ouvrir l'application

1. Dans Safari, sur iPhone : **https://mobennaceur.github.io/Robert/**
2. Touchez « Installer ROBERT » et suivez les trois étapes affichées.
3. Ouvrez l'icône. La carte montre une ville de simulation, signalée par l'étiquette « Simulation ». Touchez cette étiquette pour passer de la cliente à la chauffeuse.

Le guide détaillé est dans [docs/INSTALL.md](docs/INSTALL.md).

## Deux façons de fonctionner

| | Mode autonome | Mode connecté |
|---|---|---|
| Où sont les données | Dans le téléphone | Dans votre base PostgreSQL |
| Comptes et mots de passe | Aucun, le verrou est celui du téléphone | E-mail et mot de passe |
| Réservation entre deux téléphones | Par lien, envoyé par SMS ou WhatsApp | Immédiate, avec suivi en direct |
| Relais entre confrères | À essayer avec des confrères fictifs | Oui |
| Ce qu'il faut | Rien | Un petit serveur, voir [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |

Les deux modes exécutent les mêmes règles, écrites une seule fois dans `core/`.

## Où se trouve quoi

```
core/      règles métier, contrat des opérations, aucune dépendance
web/       application installable (TypeScript, Preact), composants et écrans
server/    API HTTP, PostgreSQL, signaux en direct, notifications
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
| [Vision](docs/VISION.md) | [Architecture](docs/ARCHITECTURE.md) | [Installation sur iPhone](docs/INSTALL.md) |
| [Exigences et parcours](docs/PRODUCT_REQUIREMENTS.md) | [Base de données](docs/DATABASE.md) | [Déploiement d'un serveur](docs/DEPLOYMENT.md) |
| [Marché](docs/MARKET_ANALYSIS.md) | [API](docs/API.md) | [Sécurité](docs/SECURITY.md) |
| [Modèle économique](docs/BUSINESS_MODEL.md) | [Design system](docs/DESIGN_SYSTEM.md) | [Tests et résultats](docs/TESTS.md) |
| [Conformité](docs/COMPLIANCE.md) | [Décisions](docs/DECISIONS.md) | [Journal des versions](CHANGELOG.md) |
| [Feuille de route](docs/ROADMAP.md) | | |

## Limites de cette version

- Aucun argent ne passe par ROBERT. Le client paie son chauffeur à bord ou par le lien de paiement de celui-ci ; les prélèvements sont calculés pour information.
- La position du chauffeur n'est partagée que si l'application reste à l'écran. Un iPhone suspend une application web dès qu'une autre passe devant, un guidage par exemple.
- Les coefficients de circulation et les règles économiques sont des hypothèses. Le test terrain doit les confirmer.
- L'exploitation commerciale demande des démarches juridiques, listées dans [docs/COMPLIANCE.md](docs/COMPLIANCE.md).

## Droits

Code non publié sous licence libre : tous droits réservés à son auteur. Les bibliothèques utilisées et leurs licences sont livrées avec l'application, dans `licences.txt`.
