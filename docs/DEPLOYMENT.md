# Déploiement

Trois publications indépendantes. La première suffit pour essayer ROBERT sur un iPhone.

| Ce que vous publiez | Ce qu'il faut | Coût |
|---|---|---|
| L'application, sur GitHub Pages | Un réglage du dépôt, une seule fois | Gratuit |
| Un serveur, pour relier plusieurs téléphones en direct | Une petite machine Linux et un nom de domaine | Selon l'hébergeur |
| L'application iPhone, sur TestFlight | Un compte Apple Developer | 99 $ par an |

## 1. L'application sur GitHub Pages

1. Ouvrez les réglages du dépôt : https://github.com/mobennaceur/Robert/settings/pages
2. Sous **Build and deployment**, dans **Source**, choisissez **GitHub Actions**.
3. Dans l'onglet **Actions**, ouvrez le dernier passage de « Site » et touchez **Re-run all jobs**.

Deux minutes plus tard, l'application répond à l'adresse https://mobennaceur.github.io/Robert/. Chaque envoi sur `main` la met ensuite à jour. Les téléphones trouvent la nouvelle version à l'ouverture et l'affichent d'eux-mêmes, quelques secondes plus tard ; leurs données ne bougent pas.

Cette version fonctionne en mode autonome. Elle peut aussi se connecter à votre serveur : dans l'application, « Compte », puis « Serveur ».

## 2. Un serveur

### Préparer la machine

Une machine à deux cœurs et 2 Go de mémoire suffit pour un pilote. Choisissez un hébergeur dans l'Union européenne : la base contiendra des trajets et des pièces d'identité. Installez Docker, puis faites pointer un nom de domaine vers l'adresse de la machine. Les ports 80 et 443 doivent être ouverts.

### Installer

```bash
git clone https://github.com/mobennaceur/Robert.git && cd Robert
cp .env.example .env
nano .env                     # ROBERT_DOMAIN et POSTGRES_PASSWORD
docker compose up -d --build
```

La première construction prend quelques minutes : elle vérifie les types, joue les essais, puis assemble l'application. Le certificat HTTPS est demandé et renouvelé sans intervention.

Vérifiez : `https://votre-domaine/v1/health` doit répondre `"ok": true`.

### Ouvrir le pilotage

La première personne de l'équipe s'inscrit dans l'application, à l'adresse du serveur. Puis, sur la machine :

```bash
docker compose exec robert node server/cli.ts equipe ajouter vous@exemple.fr
```

« Pilotage » apparaît dans son compte. Elle peut alors accepter les chauffeurs.

### Activer les notifications

```bash
docker compose run --rm robert node server/cli.ts cles
```

Recopiez les deux clés dans `.env`, ajoutez une adresse e-mail dans `ROBERT_PUSH_CONTACT`, puis relancez `docker compose up -d`. Sur iPhone, les notifications demandent que l'application soit installée sur l'écran d'accueil.

### Régler la carte

`ROBERT_DISPLAY`, dans `.env`, choisit ce qu'un client voit avant de réserver : `directions`, `network` ou `exact`. La valeur par défaut, `network`, est prévue pour la France. Lisez [COMPLIANCE.md](COMPLIANCE.md) avant d'en changer.

La carte utilise une connexion WebSocket à l'adresse `/v1/live`. Caddy la transmet sans réglage. Avec un autre frontal, autorisez cette adresse et un délai d'inactivité d'au moins une minute.

Une machine à deux cœurs tient plusieurs milliers de téléphones reliés. Les mesures sont dans [TESTS.md](TESTS.md#charge-du-temps-réel).

### Mettre à jour

```bash
git pull && docker compose up -d --build
```

Les migrations de la base s'appliquent au démarrage. Pour revenir en arrière : `git checkout` suivi du numéro de l'envoi précédent, puis la même commande.

**Exception, la version 0.4.0.** Elle convertit les kilomètres de fidélité en points et renomme une colonne : la version 0.3 ne sait plus lire cette base. Faites une sauvegarde avant la mise à jour ; un retour en arrière demande de la restaurer.

### Sauvegarde et restauration

Une copie complète est faite chaque jour dans `sauvegardes/` et gardée quatorze jours. Une sauvegarde qui reste sur la même machine ne protège pas d'une panne : recopiez ce dossier ailleurs, par exemple avec `rclone` vers un stockage chiffré.

Pour restaurer :

```bash
docker compose stop robert
docker compose exec -T base dropdb -U robert --force robert
docker compose exec -T base createdb -U robert robert
docker compose exec -T base pg_restore -U robert -d robert < sauvegardes/robert-20270407-0300.dump
docker compose start robert
```

Faites l'exercice une fois avant d'accueillir de vrais clients.

### Surveiller

| Quoi | Comment |
|---|---|
| Le serveur répond | `GET /v1/health` : 200 si la base répond aussi, 503 sinon. Un service de surveillance peut l'appeler chaque minute. |
| Les erreurs | `docker compose logs robert`, puis cherchez `"level":"error"`. Chaque erreur porte le numéro affiché à l'utilisateur. |
| L'espace disque | `docker system df` et la taille de `sauvegardes/` |

### Réglages

| Nom | Rôle | Valeur par défaut |
|---|---|---|
| `ROBERT_DOMAIN` | Nom de domaine du serveur | Obligatoire |
| `POSTGRES_PASSWORD` | Mot de passe de la base | Obligatoire |
| `ROBERT_PUSH_PUBLIC_KEY`, `ROBERT_PUSH_PRIVATE_KEY`, `ROBERT_PUSH_CONTACT` | Notifications, les trois ensemble | Désactivées |
| `ROBERT_ORIGINS` | Autres sites autorisés, par exemple `https://mobennaceur.github.io` | Aucun |
| `ROBERT_GEO_URL` | Autre installation du service d'adresses | IGN |
| `ROBERT_LOG` | `info`, `warn` ou `error` | `info` |

Une valeur absente ou incohérente arrête le serveur au démarrage, avec la liste de tout ce qui manque. Pour un environnement de préproduction, utilisez une seconde machine ou un second dossier, avec son propre `.env` et son propre nom de domaine.

### Sans Docker

Node.js 22.18 ou plus récent et PostgreSQL 16 ou 17 :

```bash
npm ci && npm run build
DATABASE_URL=postgres://… ROBERT_URL=https://robert.exemple.fr ROBERT_SITE=dist/web node server/main.ts
```

## 3. L'application iPhone

Le projet Xcode se construit sur les machines de GitHub : aucun Mac n'est nécessaire. À chaque modification, l'application est essayée sur un iPhone simulé et ses captures sont rangées dans la branche `screens`.

Pour l'installer sur de vrais téléphones par TestFlight :

1. Inscrivez-vous au [programme Apple Developer](https://developer.apple.com/programs/).
2. Dans App Store Connect, créez l'application avec l'identifiant `io.github.mobennaceur.robert`. Vous pouvez le changer avant ce premier envoi, dans `ios/App/App.xcodeproj` et `capacitor.config.json` ; il devient définitif ensuite.
3. Toujours dans App Store Connect, « Utilisateurs et accès », « Intégrations », créez une clé avec le rôle « App Manager » et téléchargez le fichier `.p8`.
4. Dans le dépôt GitHub, « Settings », « Secrets and variables », « Actions », ajoutez :

| Secret | Valeur |
|---|---|
| `APPLE_TEAM_ID` | Identifiant de votre équipe, dix caractères |
| `ASC_KEY_ID` | Identifiant de la clé |
| `ASC_ISSUER_ID` | Identifiant de l'émetteur, affiché au-dessus des clés |
| `ASC_KEY_P8` | Contenu complet du fichier `.p8` |

5. Onglet « Actions », « iPhone », « Run workflow », cochez « Envoyer sur TestFlight ».

L'envoi vers TestFlight n'a pas encore été essayé : il demande votre compte Apple. La construction et l'essai sur simulateur, eux, tournent à chaque modification.

Un passage par l'App Store demande en plus une adresse de politique de confidentialité, des captures et une déclaration sur les données. Apple refuse les applications qui se contentent d'afficher un site : la première fonction écrite pour l'iPhone, le partage de position en arrière-plan, devra être livrée avant cette étape. Elle figure dans la [feuille de route](ROADMAP.md).

## Publier une version

1. Mettez à jour `version` dans `package.json` et la section correspondante de `CHANGELOG.md`.
2. Fusionnez dans `main` et attendez que les contrôles passent.
3. Dans l'onglet Actions, ouvrez « Version », puis « Run workflow » : l'étiquette est posée et la version publiée. En ligne de commande : `git tag v0.3.0 && git push origin v0.3.0`.

GitHub rejoue les contrôles, puis publie la version avec ses notes, l'application prête à déposer sur n'importe quel hébergeur, la description de l'API et la liste des composants.
