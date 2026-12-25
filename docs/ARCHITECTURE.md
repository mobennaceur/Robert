# Architecture

## Vue d'ensemble

```mermaid
flowchart LR
  subgraph telephone["Téléphone"]
    ecrans["Écrans<br/>web/"]
    noyau1["Noyau<br/>core/"]
    base1[("Base du téléphone<br/>IndexedDB")]
    ecrans --> noyau1 --> base1
  end
  subgraph serveur["Votre serveur"]
    http["API HTTP et flux en direct<br/>server/"]
    noyau2["Noyau<br/>core/"]
    base2[("PostgreSQL")]
    http --> noyau2 --> base2
  end
  subgraph publics["Services publics et ouverts"]
    ign["IGN<br/>adresses, itinéraires"]
    ofm["OpenFreeMap<br/>fond de carte"]
    wiki["Wikipédia<br/>lieux à voir"]
    energie["Ville de Paris, ministère de l'Économie<br/>bornes, carburants"]
  end
  ecrans -- "mode connecté" --> http
  ecrans --> ofm & energie
  noyau1 -- "mode autonome" --> ign & wiki
  noyau2 --> ign & wiki
  http -- "notifications chiffrées" --> relais["Apple, Google, Mozilla, Microsoft"]
```

L'application a deux moitiés : des écrans et un noyau. Le noyau contient toutes les règles. Il s'exécute dans le téléphone en mode autonome et sur le serveur en mode connecté. Un prix, un bilan carbone ou une note de conduite se calculent donc avec le même code dans les deux cas, et les mêmes essais les vérifient.

## Le noyau

`core/` ne dépend d'aucune bibliothèque. Il se lit par dossier.

| Dossier | Contenu |
|---|---|
| `domain/` | Fonctions pures : prix, états d'une course, agenda, attribution, fidélité, conformité, heure de Paris. Tous les paramètres économiques sont réunis dans `params.ts`. |
| `green/`, `safe/`, `drive/`, `life/`, `rewards/` | Les moteurs des cinq piliers. Du calcul seulement : ils ne connaissent ni la base, ni le réseau, ni l'écran. |
| `live/` | Le monde temps réel et la simulation. |
| `api/` | Le contrat : 114 opérations, dont 30 pour les piliers côté client et chauffeur, chacune avec son adresse, le rôle requis, la forme des données acceptées et son exécution. |
| `store/` | Le modèle de données et deux magasins qui l'appliquent, en mémoire et dans PostgreSQL. |
| `ports.ts` | Ce que le noyau demande au monde extérieur : heure, identifiants, mots de passe, adresses, lieux, événements, journal. |

Une opération suit toujours le même chemin, dans `core/api/index.ts` :

1. La forme des données est vérifiée. Un champ inconnu ou mal formé arrête tout, avec le nom du champ en cause.
2. L'auteur est identifié et son rôle comparé à celui que l'opération exige.
3. Les appels extérieurs se font avant d'ouvrir la transaction, pour ne rien verrouiller pendant qu'un service répond.
4. L'opération s'exécute dans une transaction. Tout est écrit, ou rien.
5. Les écrans concernés sont prévenus, une fois les écritures validées.

`docs/openapi.json` et la liste de [API.md](API.md) sont produits à partir de ce contrat. Un contrôle refuse une modification du code qui ne les met pas à jour.

## Les cinq piliers

```mermaid
flowchart LR
  gps["Position, mouvement<br/>téléphone"] --> trace["Trace d'une conduite<br/>core/drive/recorder"]
  trace -- "effacée après analyse" --> events["Événements et synthèse<br/>core/drive/events"]
  events --> score["Note et classe<br/>core/drive/score"]
  monde["Course vécue<br/>core/live"] --> veille["Veille du trajet<br/>core/safe/watch"]
  veille --> proche["Question, puis proche<br/>core/safe/share"]
  monde --> bilan["Kilomètres avec client et à vide"]
  bilan --> carbone["Bilan carbone<br/>core/green/carbon"]
  bilan --> cout["Ce qui reste, tout payé<br/>core/life/costs"]
  score --> points["Points d'une course<br/>core/rewards/rules"]
  carbone --> points
  monde -- "horaire : ponctualité, vigilance" --> points
  points --> caisse["Avantage remis si la cagnotte le couvre<br/>core/rewards/cost"]
```

Un pilier se lit toujours au même endroit : son moteur dans `core/<pilier>/`, ses opérations dans `core/api/operations/`, ses écrans dans `web/live/app/`, son document dans `docs/`.

| Pilier | Moteur | Opérations | Écran | Document |
|---|---|---|---|---|
| Green | `core/green/` | `green.ts` | `green.tsx` | [Calcul carbone](CARBON_CALCULATION.md) |
| Safe | `core/safe/`, `core/live/escort.ts` | `safe.ts` | `safe.tsx`, `watching.tsx`, `web/live/near/` | [Protection des personnes](SAFETY_ARCHITECTURE.md) |
| Driver Score | `core/drive/` | `drive.ts` | `score.tsx` | [Méthode](DRIVER_SCORING_METHODOLOGY.md) |
| Driver Life | `core/life/` | `life.ts` | `life.tsx`, `energy.tsx`, `advice.tsx` | [Quotidien](DRIVER_LIFE.md) |
| Rewards | `core/rewards/` | `points.ts` | `rewards.tsx` | [Récompenses](REWARDS_ENGINE.md) |

La carte appelle ces opérations par sa liaison temps réel, quel que soit l'hôte. Dans la simulation et dans un salon, la plateforme entière tourne en mémoire dans le téléphone (`core/local/`) : les données y sont fictives ou locales, le calcul est celui du serveur. L'[ADR 0018](adr/0018-un-seul-contrat-pour-la-carte.md) explique ce choix.

## Écritures simultanées

Deux chauffeurs peuvent accepter la même course au même instant, un client peut toucher deux fois « Réserver ». Chaque opération déclare donc la protection dont elle a besoin.

| Mode | Isolation PostgreSQL | Emploi |
|---|---|---|
| `read` | Lecture répétable, sans écriture possible | Toutes les lectures |
| `light` | Lecture validée, avec verrou sur les lignes en jeu | Écritures dont la justesse ne dépend que de ces lignes, comme la réservation d'un prix |
| `strict` | Sérialisable, avec dix reprises au plus | Toutes les autres écritures, dont l'acceptation d'une course et la numérotation des factures |

Si dix reprises ne suffisent pas, l'appelant reçoit l'erreur `busy` et peut recommencer. Le magasin en mémoire applique les mêmes refus : une opération déclarée en lecture qui écrirait échoue dès les essais.

## Attribution d'une demande

```mermaid
sequenceDiagram
  participant C as Client
  participant R as ROBERT
  participant K as Chauffeur choisi
  participant S as Confrère
  C->>R: réserve au prix annoncé
  R->>K: demande, 10 à 60 minutes pour répondre
  K-->>R: refus, ou silence jusqu'à l'échéance
  R->>S: même course, même prix
  R->>C: « La demande passe à Sonia, au même prix »
  S->>R: accepte
  R->>C: nom, voiture, plaque, téléphone
```

L'ordre ne dépend d'aucun score caché : chauffeur choisi, confrères dans l'ordre qu'il a fixé, puis réseau par tranche de 3 km et, à distance comparable, celui qui attend depuis le plus longtemps. En dernier recours, l'équipe reçoit la course. Les règles sont affichées au chauffeur et justifiées dans l'[ADR 0008](adr/0008-attribution-par-regles-publiees.md).

Le tri lit la base en trois requêtes, quel que soit le nombre de chauffeurs : agendas, véhicules et pièces sont chargés ensemble puis comparés en mémoire.

## Carte vivante

Le monde temps réel a son propre document, [REALTIME_ARCHITECTURE.md](REALTIME_ARCHITECTURE.md). Il vit dans `core/live/`, sans dépendance au réseau ni à l'écran. `server/live.ts` le relie aux comptes par WebSocket, `core/api/live.ts` inscrit chaque étape d'une course en base. Une course prise sur la carte est ensuite une course comme les autres : historique, revenus et facture passent par le même code.

## Suivi en direct de « Mon activité »

En mode connecté, chaque écran ouvert garde un flux HTTP (`/v1/stream`). Le serveur y envoie un signal court, sans contenu : « cette course a changé ». L'écran relit alors ce qu'il affiche par les opérations habituelles, donc avec les droits habituels.

Le serveur donne signe de vie toutes les 25 secondes. Après une minute de silence, au retour de veille ou du réseau, le téléphone rouvre le flux et relit ses données. Quand l'application est fermée, le même événement part en notification chiffrée.

## Application web

TypeScript et Preact, assemblés par esbuild. Deux pages : `index.html`, la carte, et `activite.html`. La carte demande 160 Ko compressés à l'ouverture, polices comprises ; la construction échoue au-delà de 260 Ko. Le moteur de carte, 416 Ko avec son travail de fond, n'est chargé qu'à la première carte affichée.

Un service worker garde l'application dans le téléphone. Elle s'ouvre sans réseau, y compris en mode connecté, où elle attend alors le serveur et se rétablit seule. Une nouvelle version se cherche à chaque ouverture. Une fois gardée, elle remplace la page affichée dès que celle-ci est libre : jamais pendant une course, une recherche ou une saisie. Les pages d'avant la version 0.3, qui ne savent pas répondre, sont rouvertes d'office.

En mode autonome, les données vivent dans IndexedDB. Le navigateur peut les effacer s'il manque de place : l'application demande à les garder, et la sauvegarde dans un fichier reste la seule garantie.

## Application iPhone

`ios/` est un projet Xcode ordinaire : une fenêtre SwiftUI qui affiche les pages livrées dans le paquet, sans rien charger d'Internet. Capacitor fait le pont vers le système. Une fonction écrite en Swift, le partage de position en arrière-plan par exemple, s'ajoute comme un composant sans toucher aux écrans. L'[ADR 0004](adr/0004-application-web-et-coque-iphone.md) explique ce choix et ce qui le remettrait en cause.

## Services extérieurs

| Service | Emploi | Coût | Données transmises | Où le remplacer |
|---|---|---|---|---|
| Géoplateforme de l'IGN | Adresses et itinéraires | Gratuit, sans clé | Texte recherché, points de départ et d'arrivée | `core/adapters/geoplateforme.ts` |
| Photon, OSRM (FOSSGIS) | Secours pour les adresses et les itinéraires, si l'IGN tarde | Gratuit, sans clé, sans garantie de service | Les mêmes | `core/adapters/photon.ts`, `osrm.ts` |
| OpenFreeMap | Fond de carte | Gratuit, sans clé, sans garantie de service | Adresse réseau, zone affichée | `web/design/map-style.ts`, ou un serveur de tuiles à vous |
| Wikipédia | Lieux proches du trajet | Gratuit | Points du trajet, si le client l'accepte | `core/adapters/wikipedia.ts` |
| Ville de Paris, ministère de l'Économie | Bornes libres, prix des carburants, à la demande du chauffeur | Gratuit, licence ouverte | Point arrondi à 100 m | `core/adapters/energie.ts` |
| Valhalla, à installer | Limitations de vitesse du trajet prévu | Libre, une machine à prévoir | Départ et arrivée d'une course, sans nom | `core/adapters/valhalla.ts` |
| Relais MQTT publics | Salon d'essai et suivi d'un proche sans serveur | Gratuit, sans garantie | Messages chiffrés, adresse réseau | Un relais à soi, dans l'écran du salon |
| Apple, Google, Mozilla, Microsoft | Acheminement des notifications | Gratuit | Message chiffré, illisible pour eux | `server/push.ts` |

Aucun n'est indispensable pour réserver. Si l'IGN ne répond pas, la distance est estimée et l'écran le dit. Si le fond de carte manque, le tracé du trajet reste affiché. Un contrôle hebdomadaire vérifie que ces services répondent toujours sous la forme attendue.

Il n'y a ni traceur, ni mesure d'audience, ni dépendance à un outil de génération de code.

## Erreurs et journaux

Les erreurs forment une liste fermée, dans `core/api/errors.ts` : un code stable, un statut HTTP, un message en français. L'application et l'API utilisent la même. Une erreur imprévue renvoie un message neutre et un numéro de requête ; le détail ne figure que dans le journal du serveur.

Le journal est écrit en JSON, une ligne par requête : heure, numéro, opération, statut, durée. Il ne contient ni adresse, ni nom, ni jeton. Les décisions sensibles (vérification d'un chauffeur, export, modification d'un taux) sont inscrites dans la table `audit`.

## Montée en charge

Mesures du 23 décembre 2026 sur une machine à deux cœurs qui faisait aussi tourner PostgreSQL, avec 200 chauffeurs, 3 000 clients et 20 000 courses en base, et vingt appels simultanés. Elles se refont avec `node test/server/charge.ts`.

| Action | Médiane | 95 % des appels sous |
|---|---:|---:|
| Trajets d'un client | 31 ms | 42 ms |
| Agenda d'un chauffeur | 27 ms | 37 ms |
| Prix d'un trajet, hors appel à l'IGN | 40 ms | 53 ms |
| Réservation avec son chauffeur | 105 ms | 132 ms |
| Réservation dans tout le réseau | 220 ms | 269 ms |

Un seul serveur suffit très au-delà d'un pilote de 100 chauffeurs. Trois points devront changer avant d'en ajouter un second : les flux en direct et les limites de fréquence sont en mémoire et devront passer par PostgreSQL (`LISTEN` et `NOTIFY`) ou un cache partagé ; les photos des pièces devront quitter la base pour un stockage de fichiers ; la recherche par distance devra s'appuyer sur PostGIS au-delà de quelques milliers de chauffeurs.
