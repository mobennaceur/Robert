# Base de données

## Une seule description

Les tables sont décrites une fois, dans `core/store/schema.ts`. Le magasin en mémoire, qui sert au mode autonome, et le magasin PostgreSQL lisent cette description. Un essai compare la base obtenue par les migrations avec elle, colonne par colonne : une différence fait échouer le contrôle.

Dans PostgreSQL, les noms passent en minuscules avec un tiret bas (`firstName` devient `first_name`). Les montants sont des entiers en centimes, les distances des mètres, les durées des secondes. Les dates sont enregistrées avec leur fuseau ; les règles qui dépendent de l'heure locale utilisent toujours celle de Paris.

## Tables

```mermaid
erDiagram
  account ||--o| client : "réserve"
  account ||--o| driver : "conduit"
  account ||--o{ session : ouvre
  account ||--o{ notice : "reçoit"
  driver ||--o{ vehicle : utilise
  driver ||--o{ document : fournit
  document ||--o| scan : photographie
  client ||--o{ ride : "réserve"
  ride ||--o{ proposal : "est proposée"
  driver ||--o{ proposal : "reçoit"
  driver ||--o{ ride : effectue
  ride ||--o| invoice : facture
  ride ||--o{ ledger : "produit"
  account ||--o{ point : cumule
  account ||--o{ voucher : "obtient"
  partner ||--o{ offer : propose
  ride ||--o{ offer : "ouvre droit à"
```

Les tables des cinq piliers, à part pour rester lisibles :

```mermaid
erDiagram
  ride ||--o{ share : "est suivie par"
  ride ||--o{ alarm : "peut porter"
  account ||--o{ incident : "déclare"
  incident ||--o{ incident_note : contient
  incident ||--o{ proof : joint
  incident ||--o| apart : "sépare deux personnes"
  driver ||--o{ trip : conduit
  trip ||--o{ motion : "relève"
  driver ||--o{ shift : "travaille"
  driver ||--o{ expense : note
  driver ||--o{ upkeep : entretient
  driver ||--o{ elsewhere : "recopie"
  driver ||--o{ interest : "se joint à"
```

**Personnes.** `account` porte l'identité et les rôles ; une même personne peut être cliente, chauffeuse et membre de l'équipe. `client` ajoute les préférences, les accords donnés et l'origine : qui l'a amené, et depuis quand. `place` garde ses adresses. `session` contient l'empreinte du jeton de connexion, jamais le jeton.

**Chauffeurs.** `driver` réunit l'entreprise, le tarif, les horaires et la liste ordonnée des confrères. `vehicle` et `document` décrivent la voiture et les sept pièces obligatoires. `scan` contient la photo ou le PDF d'une pièce ; il est rangé à part pour que la vérification des droits d'un chauffeur ne relise pas plusieurs mégaoctets à chaque demande.

**Courses.** `quote` est un prix annoncé, valable 20 minutes et utilisable une fois. `ride` garde tout ce qui a été promis au client au moment de la réservation : trajet, tarif du chauffeur, détail du prix. Changer de tarif ensuite ne modifie donc pas une course réservée. `proposal` retrace chaque demande envoyée à un chauffeur, sa réponse et son heure.

**Argent.** `ledger` est le compte du chauffeur : frais techniques, commissions, droits d'apport, une ligne par mouvement. `invoice` contient les factures, figées à l'émission et numérotées sans trou par chauffeur et par année. `fund` est la cagnotte qui finance les récompenses.

**Récompenses et commerces.** `point` est le portefeuille du client et du chauffeur : une ligne par course, mission ou échange, avec le détail de ses raisons. Le solde se recalcule à partir des lignes ; aucun total n'est stocké. `voucher` est un avantage remis. `partner` et `offer` portent les avantages des commerces, `benefit` ceux des partenaires des chauffeurs.

**Green.** Le bilan carbone d'une course est figé dans `ride.carbon` à l'arrivée, avec les facteurs et la méthode du jour. Changer de voiture ou de facteur ensuite ne modifie pas un bilan passé.

**Safe.** `share` est un lien de suivi, dont l'identifiant est le secret. `alarm` garde une alerte, sa position et qui l'a vue. `incident`, `incident_note` et `proof` forment un dossier. `apart` empêche deux personnes d'être remises en relation.

**Driver Score.** `trip` résume une conduite : distance, durées, relances, appuis. `motion` contient un événement avec sa valeur, sa limitation, son statut et la réponse à une contestation. Le tracé seconde par seconde n'a pas de table : il ne quitte pas le téléphone.

**Driver Life.** `shift` est le carnet de bord, `expense` les dépenses, `upkeep` l'entretien, `elsewhere` les relevés d'autres plateformes, `interest` les achats groupés auxquels le chauffeur se joint.

**Exploitation.** `notice` et `push` pour les notifications, `ticket` pour les signalements, `audit` pour les décisions sensibles, `setting` pour les fonctions que l'équipe peut éteindre.

## Garanties confiées à la base

| Règle | Moyen |
|---|---|
| Une adresse e-mail, un compte | Index unique sur `account.email` |
| Une course, une facture | Index unique sur `invoice.ride_id` |
| Des factures sans trou ni doublon | Index unique sur chauffeur, année et numéro, dans une transaction sérialisable |
| Une pièce de chaque sorte par chauffeur | Index unique sur `document (driver_id, kind)` |
| Un téléphone, un seul compte notifié | Index unique sur `push.endpoint` |
| Un prix ne sert qu'une fois | Ligne verrouillée puis supprimée à la réservation |
| Une mission ne paie qu'une fois par mois | Identifiant de la ligne de points : compte, mois et mission |
| La cagnotte ne promet pas plus qu'elle ne contient | Total calculé par la base dans la transaction sérialisable de l'échange |

Ces règles sont éprouvées avec des appels simultanés sur une vraie base, dans `test/server/pg.test.ts`.

## Durées de conservation

| Donnée | Durée | Mise en œuvre |
|---|---|---|
| Position d'un chauffeur | Jusqu'à la fin de la course | Seule la dernière est gardée, puis effacée |
| Prix annoncés | 24 heures après leur échéance | Nettoyage horaire du serveur |
| Sessions | 30 jours sans ouvrir l'application | Prolongées à l'usage, nettoyées chaque heure |
| Avis reçus dans l'application | 90 jours | Nettoyage horaire du serveur |
| Conduites et événements | 180 jours | Travail périodique, `forgetDrives` |
| Lien de suivi d'un proche | 30 minutes après l'arrivée | Le lien s'éteint seul, ou dès qu'il est coupé |
| Pièces d'un dossier d'incident, puis dossier | 1 an, puis 3 ans après la clôture | Travail périodique, `tidySafety` |
| Dépenses, carnet, relevés d'autres plateformes | Tant que le compte existe | Effacés avec lui |
| Coordonnées partagées entre client et chauffeur | 24 heures après la course | Masquées à l'affichage |
| Compte supprimé par la personne | Immédiat | Identité, coordonnées, préférences, pièces, points, partages, alertes, conduites, dépenses et avis effacés ; ses trajets sont réduits à la commune, ses messages et ses pièces retirés des dossiers d'incident |
| Factures | 10 ans, obligation comptable | Conservées après la suppression du compte |

## Faire évoluer la base

Les migrations sont des fichiers SQL numérotés, dans `server/migrations/`. Le serveur applique à son démarrage celles qui manquent, chacune dans une transaction, et note leur nom dans la table `migration`. Deux serveurs qui démarrent ensemble ne les appliquent qu'une fois.

1. Modifier `core/store/schema.ts`.
2. Ajouter un fichier, par exemple `0003_code_postal.sql`. Un fichier déjà publié ne se modifie jamais.
3. Si le mode autonome est concerné, augmenter `VERSION` dans `web/platform/storage.ts`.
4. Lancer `npm run test:server` : l'essai de comparaison confirme que le fichier SQL et le modèle disent la même chose.

Une migration ne supprime une colonne que dans une version suivante, quand plus aucun code en service ne la lit.

## Version 0.4.0

`0002_piliers.sql` crée les tables des piliers, convertit chaque ligne de `kilometer` en `point`, un pour un, puis supprime l'ancienne table. Les téléphones font la même conversion à l'ouverture (`core/store/upgrade.ts`). La version 0.3 ne sait plus lire cette base : voir [DEPLOYMENT.md](DEPLOYMENT.md).

## Sauvegarde

Le déploiement fourni sauvegarde la base chaque jour et garde quatorze jours. La restauration est essayée à chaque modification du projet, sur les machines de GitHub. La procédure figure dans [DEPLOYMENT.md](DEPLOYMENT.md#sauvegarde-et-restauration).
