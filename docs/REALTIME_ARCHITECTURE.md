# Architecture temps réel

Ce document décrit comment ROBERT sait qui est connecté, où vont les voitures, et comment chaque téléphone reçoit ce qu'il a le droit de voir.

## Vue d'ensemble

```mermaid
flowchart LR
  subgraph Telephones["Téléphones"]
    C["Client"]
    D["Chauffeur"]
  end
  subgraph Serveur["Serveur ROBERT"]
    G["Passerelle WebSocket"] --> M["Monde réel, en mémoire"]
    M --> G
    M --> P[("PostgreSQL : comptes, courses, factures")]
  end
  C <--> G
  D <--> G
  S["Monde de simulation, dans le téléphone"] -.-> C
  S -.-> D
```

Le **monde** est un module unique, `core/live/world.ts`. Il reçoit des ordres, applique les règles et produit, pour chaque personne, la vue qui lui revient. Le même code tourne à trois endroits :

- sur le serveur, pour le monde réel ;
- dans le téléphone, pour la simulation ;
- dans le téléphone de l'organisateur, pour un essai à quelques appareils sans serveur.

Une règle de confidentialité est donc écrite une fois, et vérifiée une fois.

## Ce qui circule

Le téléphone ouvre une connexion WebSocket et envoie `bonjour`, avec son rôle et sa session. Ensuite :

| Sens | Message | Contenu |
|---|---|---|
| Vers le serveur | `position` | Point, cap, précision, heure de la mesure |
| Vers le serveur | `cadre` | Les tuiles de carte visibles à l'écran |
| Vers le serveur | `ordre` | Une action, avec un numéro unique |
| Vers le téléphone | `ville` | Pour chaque tuile : voitures, directions, demande |
| Vers le téléphone | `moi` | Ma situation : propositions, demande, course |
| Vers le téléphone | `refus` | L'ordre refusé et la raison, en clair |

`ville` est identique pour toutes les personnes de même rôle qui regardent la même tuile. Il est calculé une fois par seconde et par tuile, puis envoyé à tous ses abonnés. `moi` part dès que quelque chose change pour une personne. Cette séparation fait tenir la charge : ajouter mille clients dans le même quartier n'ajoute aucun calcul.

## Présence

Une personne est présente tant que sa connexion répond. Le serveur envoie un signe de vie toutes les 25 secondes ; deux silences de suite ferment la connexion.

Une position a un âge. Le seuil dépend de ce que l'on en fait :

| Âge de la position d'une voiture | Effet |
|---|---|
| Moins de 15 s | Affichée normalement |
| De 15 à 45 s | Pâlie, avec l'heure de la dernière mesure pour le client de la course |
| Plus de 45 s | Retirée de la carte publique et des propositions |

Une course en cours ne s'arrête jamais pour cette raison. Le client voit « dernière position il y a 40 secondes ».

## États et transitions

```mermaid
stateDiagram-v2
  state "Client" as cl {
    [*] --> Connecté
    Connecté --> Cherche : destination choisie
    Cherche --> Connecté : effacée, ou 10 min
    Cherche --> Demande : envoyée
    Demande --> Cherche : sans réponse, annulée
    Demande --> EnRoute : acceptée
    EnRoute --> Connecté : terminée
  }
```

Un ordre qui ne correspond pas à l'état courant est refusé avec une phrase. Deux chauffeurs qui acceptent la même demande sont départagés par l'ordre d'arrivée dans le monde, qui traite un ordre à la fois. Le second lit « Un confrère vient de la prendre ».

## Demandes et directions

Une direction ouverte contient un point de départ prévu, une arrivée, une remise et un détour maximal. Quand un client cherche, le monde calcule pour chaque direction le temps sans client ajouté au chauffeur :

`approche + fin de retour − retour seul`

La direction est proposée si ce temps reste sous le détour accepté et si l'attente du client reste sous 15 minutes. Les chauffeurs libres à moins de 15 minutes complètent la liste. Trois propositions au plus sont envoyées, sans position.

La demande va à la personne choisie. Elle a 30 secondes. Sans réponse, le client est interrogé avant tout changement de personne ou de prix.

## Confidentialité

La règle générale tient en une phrase : une donnée non autorisée ne quitte pas le serveur. Le téléphone n'a rien à masquer.

**Clients.** Leur position n'est jamais envoyée aux chauffeurs. Elle est rangée dans une alvéole d'environ 500 mètres. Les personnes simplement connectées sont comptées à partir de cinq par alvéole ; en dessous, rien n'est affiché. Une personne qui cherche est comptée seule, parce qu'elle a fait un geste pour être visible. Le point exact est donné au chauffeur qui a accepté, et à lui seul.

**Voitures.** Avant une réservation, un réglage du serveur choisit l'affichage :

| Réglage | Ce que voit un client | Usage |
|---|---|---|
| `directions` | Les directions ouvertes et le nombre de voitures | Le plus prudent |
| `reseau` | En plus, toutes les voitures en ville, sans nom ni disponibilité, avec 20 secondes de retard, soit une centaine de mètres | Réglage par défaut en France |
| `exact` | Position et disponibilité | Taxis, ou pays qui l'autorisent |

Une voiture qui transporte quelqu'un disparaît de la carte publique à moins de 300 mètres du départ et de l'arrivée. Personne ne peut en déduire une adresse.

**Conservation.** Les positions vivent en mémoire et ne sont jamais écrites en base. Le tracé d'une course est gardé le temps légal de la facture, sans les positions intermédiaires.

## Reconnexion

La connexion tombe souvent : tunnel, ascenseur, changement d'antenne. Le téléphone réessaie après une demi-seconde, puis une, deux, quatre et jusqu'à quinze, avec une part de hasard pour éviter que tout le monde revienne ensemble. Au retour de l'application au premier plan, il réessaie tout de suite.

Chaque ordre porte un numéro unique. Le téléphone le renvoie tant qu'il n'a pas reçu de réponse ; le monde reconnaît un ordre déjà traité et renvoie la même réponse. Une demande ne part donc jamais deux fois.

À la reconnexion, le serveur renvoie la situation complète. Le téléphone ne rejoue rien.

## Batterie

Le rythme des positions suit l'utilité :

| Situation | Mesure envoyée |
|---|---|
| Client connecté, carte ouverte | Une fois, puis tous les 200 mètres |
| Client à 150 mètres de sa voiture | Toutes les 3 secondes |
| Chauffeur libre, à l'arrêt | Une fois par minute |
| Chauffeur libre, en mouvement | Toutes les 8 secondes ou 60 mètres |
| En approche ou à bord | Toutes les 3 secondes ou 25 mètres |
| Application en arrière-plan | Aucune, sauf chauffeur en course avec l'application iPhone native |

La carte aide aussi : le fond n'est pas redessiné quand seules les voitures bougent. Un calque séparé les anime à trente images par seconde.

**Limite à connaître.** Sur iPhone, une application web s'arrête quand l'écran s'éteint. L'écran reste donc allumé pendant le service, ce qu'iOS permet [depuis la version 18.4](https://progressier.com/pwa-capabilities/screen-wake-lock) pour une application installée. Le suivi écran éteint demande la coque native et une autorisation « toujours ».

## Notifications

Quand un téléphone n'est pas connecté, une demande ou une acceptation part par notification chiffrée. Ce canal existe depuis la version précédente. Il ne transporte jamais de position.

## Montée en charge

Un seul processus suffit au lancement. Les chiffres mesurés figurent dans [TESTS.md](TESTS.md).

Au-delà, le découpage est géographique : une ville, un processus. Les mondes ne partagent rien, sauf les comptes. La passerelle lit la ville dans l'adresse de connexion et dirige vers le bon processus. Une ville trop grande se coupe en deux, avec une bande commune où les deux processus voient les mêmes voitures.

Un processus qui s'arrête perd les présences, qui se reconstruisent en quelques secondes, mais aucune course : chaque changement d'état d'une course est écrit en base avant d'être annoncé.

## Protection

- Une session par connexion, vérifiée à l'ouverture. L'origine de la page est contrôlée.
- Trente messages par dix secondes au plus ; au-delà, la connexion ralentit puis ferme.
- Une position qui suppose plus de 200 km/h est ignorée et comptée. Dix de suite ferment la session chauffeur.
- Les messages dépassant 4 Ko sont refusés.
- Le monde réel et la simulation n'ont ni la même adresse, ni la même base, ni le même format d'identifiant. Un identifiant de simulation commence par `s-` et le monde réel le refuse.

## Services externes

| Besoin | Service | Si le service ne répond pas |
|---|---|---|
| Fond de carte | OpenFreeMap, données OpenStreetMap | Rues embarquées, ou rubans seuls |
| Itinéraires | Géoplateforme de l'IGN | Estimation au vol d'oiseau, signalée |
| Adresses | Géoplateforme, puis Photon | Lieux récents, ou point posé sur la carte |
| Récits | Wikipédia | Pas de récit |
| Parkings et bornes | OpenStreetMap | Pas d'escale proposée |

Aucun de ces services ne demande de clé ni de compte. Chacun est derrière une interface dans `core/adapters/` et se remplace sans toucher au reste.
