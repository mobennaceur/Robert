# API

Le serveur expose près de 80 opérations en HTTP et JSON. L'application les utilise, une autre peut le faire : une version Android, un logiciel d'hôtel, un tableur.

La description lisible par une machine est dans [openapi.json](openapi.json). Le serveur la publie aussi à l'adresse `/v1/openapi.json`. Les deux viennent du code, comme la liste en bas de cette page.

## Principes

**Adresses.** Tout commence par `/v1`. Une modification qui casserait un client existant passerait par `/v2`, et les deux versions coexisteraient.

**Identité.** `POST /v1/sessions` échange une adresse e-mail et un mot de passe contre un jeton. Il s'envoie ensuite dans l'en-tête, jamais dans l'adresse :

```
authorization: Bearer <jeton>
```

Une session s'éteint après 30 jours sans utilisation. `POST /v1/sessions/close` la ferme, avec `everywhere: true` pour fermer toutes celles du compte.

**Unités.** Les montants sont en centimes, les distances en mètres, les durées en secondes, les dates en ISO 8601 avec leur fuseau. Une date saisie par une personne, « le 7 avril à 10 h », s'entend à l'heure de Paris.

**Erreurs.** Une seule forme, avec un code stable, un message affichable en français et un numéro à citer pour retrouver la requête dans le journal.

```json
{ "error": { "code": "quote_expired", "message": "Ce prix a expiré. Relancez le calcul.", "requestId": "5f0c1a9e2b7d" } }
```

| Statut | Codes les plus courants |
|---|---|
| 400 | `invalid`, avec le champ en cause dans `field` |
| 401 | `auth_required`, `bad_credentials` |
| 403 et 404 | `forbidden`, `not_found`. Une course qui appartient à quelqu'un d'autre répond `not_found`. |
| 409 | `wrong_state`, `quote_expired`, `email_taken` |
| 422 | `too_soon`, `too_far`, `outside`, `driver_unavailable`, `documents_missing` |
| 429 | `rate_limited` |
| 503 | `geo_unavailable`, `busy` : la même requête peut être rejouée |

**Limites.** Par adresse réseau : 10 connexions ou inscriptions par quart d'heure, 12 réservations sans compte par heure, 60 calculs de prix et 90 recherches d'adresse par minute, 400 requêtes par minute pour le reste.

## Exemple : réserver depuis la page d'un chauffeur

Sans compte, en trois requêtes. Cet exemple est joué tel quel par `test/server/http.test.ts`, contre un vrai serveur.

La page publique donne le nom, la voiture et les tarifs du chauffeur :

```http
GET /v1/public/drivers/karim-e-1a2b
```

Un prix ferme se demande avec les deux adresses et l'heure. Il vaut 20 minutes :

```http
POST /v1/quotes

{
  "from": { "label": "Gare de Lyon, 75012 Paris", "lat": 48.8443, "lon": 2.3743 },
  "to": { "label": "Parvis de La Défense, 92800 Puteaux", "lat": 48.8917, "lon": 2.2389 },
  "pickupAt": "2027-04-07T10:00:00+02:00",
  "driverSlug": "karim-e-1a2b"
}
```

La réservation reprend l'identifiant reçu dans `id`. Sa réponse contient `token`, le jeton du lien de suivi :

```http
POST /v1/public/rides

{
  "quoteId": "b1n8k0f3v2",
  "firstName": "Claire",
  "lastName": "Martin",
  "phone": "06 12 34 56 78",
  "options": { "passengers": 1, "bags": 0, "electric": false },
  "payMethod": "onboard",
  "relayAllowed": true
}
```

## Suivre les changements

`GET /v1/stream` garde la connexion ouverte et envoie une ligne à chaque changement qui concerne le compte. Avec `?ride=<jeton de suivi>`, il suit une seule course sans compte.

```
data: {"accountId":"…","kind":"confirmed","rideId":"…","notice":{"title":"Course confirmée","body":"…"}}
```

Le signal dit ce qui a bougé. L'état complet se relit par l'opération correspondante. Une ligne de service arrive toutes les 25 secondes ; un client qui n'a rien reçu depuis une minute doit rouvrir le flux et relire ses données.

## Carte en direct

`GET /v1/live` ouvre une connexion WebSocket. Le premier message présente la personne avec le jeton de sa session :

```json
{ "t": "hello", "v": 2, "session": "<jeton>", "profile": { "role": "client", "name": "Camille" }, "at": [2.3402, 48.8799] }
```

Le nom, la voiture et les droits sont relus dans la base ; seul le rôle demandé est retenu. Viennent ensuite les positions, le cadre visible et les ordres. Les messages, leurs limites et les règles de visibilité sont dans [REALTIME_ARCHITECTURE.md](REALTIME_ARCHITECTURE.md#messages), et leur forme exacte dans `core/live/protocol.ts`. Le numéro de version change dès qu'un message change de forme.

## Récupérer ses données

`GET /v1/me/export` renvoie à toute personne la totalité de ses données. Un chauffeur exporte aussi ses courses, ses factures et sa clientèle : elles lui appartiennent, qu'il reste ou qu'il parte. L'équipe exporte les tables comptables avec `GET /v1/ops/exports/{table}`, et chaque export est inscrit au journal.

## Opérations

<!-- operations : produit par npm run docs -->

### Comptes

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `POST /v1/accounts` | `account.register` | ouvert | Crée un compte client, entreprise ou chauffeur et ouvre une session. |
| `POST /v1/me/roles` | `account.addRole` | compte | Ajoute l’espace client ou chauffeur à un compte existant. |
| `POST /v1/sessions` | `session.open` | ouvert | Ouvre une session avec une adresse e-mail et un mot de passe. |
| `POST /v1/sessions/close` | `session.close` | compte | Ferme la session en cours, ou toutes les sessions du compte. L’appareil cité ne reçoit plus de notification. |
| `GET /v1/me` | `me` | compte | Profil, espaces ouverts et notifications non lues. |
| `PATCH /v1/me` | `me.update` | compte | Modifie l’identité et les coordonnées. |
| `PUT /v1/me/password` | `me.password` | compte | Change le mot de passe et déconnecte les autres appareils du compte. |
| `PATCH /v1/me/client` | `me.client` | client | Préférences de voyage, consentements et accord pour le relais. |
| `GET /v1/me/export` | `me.export` | compte | Copie de toutes les données de la personne, au format JSON (droit à la portabilité). |
| `DELETE /v1/me` | `me.delete` | compte | Supprime le compte et les données personnelles. Seules les factures restent, pour la durée légale de conservation. |
| `GET /v1/places` | `places.list` | client | Adresses enregistrées. |
| `POST /v1/places` | `places.save` | client | Enregistre une adresse, 20 au maximum. |
| `DELETE /v1/places/{id}` | `places.remove` | client | Supprime une adresse enregistrée. |

### Notifications

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `GET /v1/notices` | `notices.list` | compte | Cinquante dernières notifications. |
| `POST /v1/notices/read` | `notices.read` | compte | Marque les notifications comme lues. |
| `POST /v1/push` | `push.save` | compte | Enregistre un appareil pour les notifications système. |

### Adresses

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `GET /v1/geo/search` | `geo.search` | ouvert | Recherche une adresse en France. Le fournisseur se change dans la configuration du serveur. |
| `GET /v1/geo/reverse` | `geo.reverse` | ouvert | Adresse la plus proche d’une position. |

### Réservation

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `POST /v1/quotes` | `quotes.create` | ouvert | Prix ferme d’un trajet, valable 20 minutes. |
| `POST /v1/rides` | `rides.create` | client | Réserve au prix annoncé. La demande part au chauffeur choisi, puis à ses confrères. |
| `GET /v1/rides` | `rides.list` | client | Trajets du client, à venir puis passés. |
| `GET /v1/statements/{month}` | `rides.statement` | client | Relevé d’un mois : courses terminées, numéro de facture, montant dû et chauffeur à régler. Prévu pour les entreprises. |
| `GET /v1/rides/{id}` | `rides.get` | compte | Détail d’une course, pour son client, son chauffeur ou le pilotage. |
| `POST /v1/rides/{id}/cancel` | `rides.cancel` | client | Annule une course. Gratuit jusqu’à 4 heures avant le départ, ou dans les 15 minutes qui suivent la réservation. |
| `POST /v1/rides/{id}/report` | `rides.report` | compte | Signale un problème. Le pilotage répond dans l’application. |
| `GET /v1/rides/{id}/sights` | `rides.sights` | client | Lieux à voir le long du trajet, à la demande et avec l’accord du client. |
| `GET /v1/suggestions` | `suggestions.list` | client | Trajets habituels, déduits de l’historique du client et calculés sans service externe. |
| `POST /v1/rides/claim` | `rides.claim` | client | Rattache au compte une course réservée sans compte, à partir de son lien secret. |
| `GET /v1/rides/{id}/invoice` | `invoices.forRide` | compte | Facture d’une course, pour son client ou son chauffeur. |

### Page de réservation

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `GET /v1/public/drivers/{slug}` | `public.driver` | ouvert | Page publique d’un chauffeur. |
| `GET /v1/public/quotes/{quoteId}/availability` | `public.available` | ouvert | Indique si l’horaire tient dans l’agenda du chauffeur, sans détailler ses courses. |
| `POST /v1/public/rides` | `public.book` | ouvert | Réserve sans créer de compte. La réponse contient le lien de suivi. |
| `GET /v1/public/rides/{token}` | `public.ride` | ouvert | Suivi d’une course à partir de son lien secret. |
| `POST /v1/public/rides/{token}/cancel` | `public.cancel` | ouvert | Annule une course à partir de son lien secret. |
| `GET /v1/public/rides/{token}/invoice` | `public.invoice` | ouvert | Facture d’une course à partir de son lien secret. |

### Chauffeur

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `GET /v1/driver` | `driver.get` | chauffeur | Dossier complet du chauffeur : profil, véhicule, pièces, confrères. |
| `PUT /v1/driver` | `driver.save` | chauffeur | Enregistre le profil professionnel. |
| `PUT /v1/driver/vehicle` | `driver.vehicle` | chauffeur | Enregistre le véhicule. |
| `PUT /v1/driver/documents/{kind}` | `driver.document` | chauffeur | Dépose ou remplace une pièce. Toute modification relance la vérification. |
| `POST /v1/driver/submit` | `driver.submit` | chauffeur | Transmet le dossier pour vérification. |
| `PUT /v1/driver/tariff` | `driver.tariff` | chauffeur | Fixe les prix appliqués à sa propre clientèle. |
| `PUT /v1/driver/schedule` | `driver.schedule` | chauffeur | Horaires de la semaine et jours particuliers. Les minutes sont comptées depuis minuit, heure de Paris. |
| `PUT /v1/driver/relays` | `driver.relays` | chauffeur | Désigne jusqu’à 5 confrères, dans l’ordre d’appel. Chaque confrère est reconnu par l’identifiant de sa page. |
| `POST /v1/driver/position` | `driver.position` | chauffeur | Partage la position pendant l’approche et la course. Seule la dernière position est gardée, puis effacée à l’arrivée. |
| `GET /v1/driver/agenda` | `driver.agenda` | chauffeur | Courses d’une journée, avec l’approche estimée entre deux courses. |
| `GET /v1/driver/proposals` | `driver.proposals` | chauffeur | Demandes en attente. Le revenu net et la raison de l’attribution sont affichés avant toute réponse. |
| `POST /v1/proposals/{id}/accept` | `proposals.accept` | chauffeur | Accepte une demande. |
| `POST /v1/proposals/{id}/decline` | `proposals.decline` | chauffeur | Refuse une demande. Un refus n’a aucune conséquence sur les demandes suivantes. |
| `POST /v1/rides/{id}/advance` | `driver.advance` | chauffeur | Passe à l’étape suivante : en route, arrivé, à bord, ou client absent. |
| `POST /v1/rides/{id}/complete` | `driver.complete` | chauffeur | Termine la course, enregistre le paiement et émet la facture. |
| `POST /v1/rides/{id}/paid` | `driver.paid` | chauffeur | Enregistre un paiement reçu après la course. |
| `POST /v1/rides/{id}/release` | `driver.release` | chauffeur | Se retire d’une course confirmée. Elle passe aussitôt aux confrères désignés. |
| `POST /v1/driver/rides` | `driver.book` | chauffeur | Ajoute une course prise par téléphone. Le client rejoint la clientèle du chauffeur s’il n’avait pas encore de compte. |
| `GET /v1/driver/earnings` | `driver.earnings` | chauffeur | Revenus d’un mois : courses, prélèvements, apports, plafond et répartition par origine. |
| `GET /v1/driver/rides` | `driver.history` | chauffeur | Courses effectuées, annulées ou non honorées. |
| `GET /v1/driver/clients` | `driver.clients` | chauffeur | Clientèle amenée par le chauffeur. Elle lui appartient et s’exporte à tout moment. |
| `GET /v1/driver/invoices` | `driver.invoices` | chauffeur | Factures émises au nom du chauffeur. |

### Avantages

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `GET /v1/rides/{id}/offers` | `offers.forRide` | client | Avantages des commerces proches de la destination, si le client a donné son accord. |
| `POST /v1/rides/{id}/offers` | `offers.take` | client | Demande le code à présenter au commerce. |

### Commerces

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `GET /v1/public/partners/{id}` | `partner.public` | ouvert | Nom du commerce et avantage proposé, pour sa page de validation. |
| `POST /v1/public/partners/{id}/validate` | `partner.validate` | ouvert | Le commerce constate la visite avec son code personnel et déduit lui-même l’avantage de l’addition. Le chauffeur reçoit la moitié des frais de visite. |

### Écologie

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `GET /v1/driver/green` | `green.driver` | chauffeur | Tableau de bord carbone du chauffeur : semaine, mois, cumul, évolution, niveau, rang et émissions mesurées. |
| `GET /v1/green` | `green.client` | client | Empreinte des trajets d’un client : mois, année, évolution, part sans échappement et défi collectif. |
| `GET /v1/rides/{id}/carbon` | `green.ride` | compte | Bilan carbone d’une course, avec chaque étape du calcul et ses sources. |
| `GET /v1/green/report` | `green.report` | compte | Bilan d’une période : par voyageur, véhicule, énergie et mois, avec un export pour le bilan d’émissions d’une entreprise. |
| `PUT /v1/driver/vehicle/energy` | `green.vehicle` | chauffeur | Carburant, consommation homologuée et compteur du véhicule. Ces valeurs entrent dans chaque bilan carbone. |

### Pilotage

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `GET /v1/ops/green` | `ops.green` | équipe | Bilan carbone de toute la plateforme sur une période. |
| `POST /v1/ops/drivers/{id}/vehicle-check` | `ops.vehicle` | équipe | Confirme l’énergie d’un véhicule après lecture de sa carte grise. Sans ce contrôle, aucun niveau écologique n’est attribué. |
| `GET /v1/ops/incidents` | `ops.incidents` | équipe | Dossiers de sécurité, les plus graves et les plus urgents d’abord. |
| `POST /v1/ops/incidents/{id}` | `ops.incident` | équipe | Fait avancer un dossier : étude, question à la personne, clôture motivée. Chaque passage est daté et conservé. |
| `GET /v1/ops/contests` | `ops.contests` | équipe | Événements de conduite contestés, en attente d’une réponse. |
| `POST /v1/ops/contests/{id}` | `ops.contest` | équipe | Répond à une contestation : retire l’événement ou le maintient, avec une explication. |
| `POST /v1/ops/benefits` | `ops.benefit` | équipe | Enregistre une offre partenaire signée. Rien n’est montré aux chauffeurs sans contrat. |
| `GET /v1/ops/overview` | `ops.overview` | équipe | Ce qui demande une action, l’avancement du test terrain et l’état de la cagnotte. |
| `GET /v1/ops/drivers/{id}` | `ops.driver` | équipe | Dossier d’un chauffeur avec le contenu de ses pièces. Chaque consultation est tracée. |
| `GET /v1/ops/rides/{id}` | `ops.ride` | équipe | Détail d’une course, avec les coordonnées des deux parties. |
| `POST /v1/ops/documents/{id}` | `ops.document` | équipe | Accepte ou refuse une pièce. Le dossier est accepté quand toutes les pièces le sont. |
| `POST /v1/ops/drivers/{id}/status` | `ops.driverStatus` | équipe | Suspend ou rétablit un chauffeur. La décision est motivée et prise par une personne. |
| `GET /v1/ops/rides/{id}/candidates` | `ops.candidates` | équipe | Chauffeurs acceptés, avec leur disponibilité pour une course sans solution. |
| `POST /v1/ops/rides/{id}/assign` | `ops.assign` | équipe | Affecte une course à un chauffeur, avec son accord obtenu par téléphone. |
| `POST /v1/ops/rides/{id}/retry` | `ops.retry` | équipe | Relance la recherche d’un chauffeur. |
| `POST /v1/ops/rides/{id}/taxi` | `ops.taxi` | équipe | Remplace le chauffeur par un taxi et enregistre l’écart de prix pris en charge. |
| `POST /v1/ops/rides/{id}/cancel` | `ops.cancel` | équipe | Annule une course à la demande d’une partie. Les frais prévus au client peuvent être abandonnés. |
| `POST /v1/ops/companies/{id}` | `ops.company` | équipe | Accepte ou refuse un compte entreprise. |
| `POST /v1/ops/partners` | `ops.partner` | équipe | Crée ou modifie un commerce et son avantage. Le code personnel du commerce est renvoyé une seule fois. |
| `POST /v1/ops/tickets/{id}` | `ops.ticket` | équipe | Répond à un signalement et le clôt. |
| `PUT /v1/ops/flags` | `ops.flags` | équipe | Allume ou éteint la fidélité, les offres et les lieux à voir. |
| `GET /v1/ops/exports/{table}` | `ops.export` | équipe | Lignes brutes d’une table, pour un tableur ou un comptable. |

### Protection

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `POST /v1/rides/{id}/shares` | `safe.share` | compte | Crée un lien de suivi pour un proche. Il montre la course en cours, puis s’éteint trente minutes après l’arrivée. |
| `DELETE /v1/shares/{id}` | `safe.unshare` | compte | Coupe un partage. Le lien ne montre plus rien. |
| `GET /v1/public/shares/{id}` | `safe.watch` | ouvert | Course partagée, vue par un proche : trajet, voiture, prénom du chauffeur, progression et heure d’arrivée. |
| `POST /v1/public/shares/{id}/seen` | `safe.seen` | ouvert | Le proche a ouvert le suivi, ou vu l’alerte. La personne à bord le sait aussitôt. |
| `GET /v1/safe` | `safe.overview` | compte | Partages de la course en cours, alertes passées et dossiers ouverts par la personne. |
| `POST /v1/incidents` | `incidents.create` | compte | Déclare un incident. La course, ses horaires et ses vérifications sont joints ; une mise à l’écart prend effet aussitôt si la situation l’exige. |
| `POST /v1/incidents/{id}/notes` | `incidents.add` | compte | Ajoute un message ou une pièce à un dossier : photo ou PDF, 1,5 Mo au maximum, cinq pièces. |

### Conduite

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `POST /v1/driver/trips` | `drive.record` | chauffeur | Enregistre une conduite analysée par le téléphone : distances, durées et événements. Le tracé GPS n’est pas envoyé. |
| `GET /v1/driver/limits` | `drive.limits` | chauffeur | Limitations de vitesse du trajet en cours, segment par segment. Le service reçoit le trajet prévu, jamais la trace du chauffeur. |
| `GET /v1/driver/score` | `drive.score` | chauffeur | Score de conduite, fourchette, détail, évolution, événements et conseil chiffré. |
| `POST /v1/driver/events/{id}/contest` | `drive.contest` | chauffeur | Conteste un événement de conduite. Il cesse aussitôt de compter ; une personne répond ensuite. |

### Quotidien

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `GET /v1/driver/life` | `life.overview` | chauffeur | Rentabilité réelle d’une période : ce qui reste par heure et par kilomètre, coût du vide, seuil de rentabilité, échéances. |
| `GET /v1/driver/logbook` | `life.days` | chauffeur | Carnet de bord : services, heures, kilomètres avec et sans client, avec un export. |
| `GET /v1/driver/expenses` | `life.expenses` | chauffeur | Dépenses professionnelles, les plus récentes d’abord. |
| `POST /v1/driver/expenses` | `life.expense` | chauffeur | Note une dépense. Un plein ou une recharge porte sa quantité : il sert aussi à mesurer les émissions. |
| `DELETE /v1/driver/expenses/{id}` | `life.expenseRemove` | chauffeur | Retire une dépense saisie par erreur. |
| `GET /v1/driver/elsewhere` | `life.elsewhere` | chauffeur | Relevés saisis pour d’autres plateformes, les plus récents d’abord. |
| `POST /v1/driver/elsewhere` | `life.elsewhereAdd` | chauffeur | Recopie le relevé d’une autre plateforme : prix payés, prélèvement, heures et kilomètres. Seul le chauffeur le voit. |
| `DELETE /v1/driver/elsewhere/{id}` | `life.elsewhereRemove` | chauffeur | Retire un relevé saisi par erreur. |
| `PUT /v1/driver/upkeep` | `life.upkeep` | chauffeur | Ajoute ou met à jour un entretien : intervalle, dernier passage. Sans intervalle donné, la liste usuelle est proposée. |
| `PUT /v1/driver/life` | `life.settings` | chauffeur | Part du chiffre d’affaires mise de côté pour les cotisations. Pour un micro-entrepreneur, elle est connue. |
| `GET /v1/driver/benefits` | `life.benefits` | chauffeur | Avantages signés avec des partenaires, et nombre de chauffeurs intéressés par famille d’achat. |
| `POST /v1/driver/benefits/interest` | `life.interest` | chauffeur | Se joint à un achat groupé, ou s’en retire. Le nombre de chauffeurs sert d’argument à la négociation. |

### Points

| Requête | Opération | Accès | Rôle |
|---|---|---|---|
| `GET /v1/points` | `points.wallet` | compte | Portefeuille : solde, niveau, missions, défi collectif, avantages et historique. Un point n’est pas de l’argent. |
| `POST /v1/points/redeem` | `points.redeem` | compte | Échange des points contre un avantage. La cagnotte doit déjà le couvrir : le programme ne promet jamais plus qu’elle ne contient. |

<!-- fin des operations -->
