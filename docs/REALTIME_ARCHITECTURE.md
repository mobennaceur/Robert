# Architecture temps réel

Comment ROBERT sait qui est là, où vont les voitures, et ce que chaque téléphone a le droit de voir. Ce document décrit le code en place. Les mesures sont dans [TESTS.md](TESTS.md#charge-du-temps-réel).

## Un moteur, trois hôtes

```mermaid
flowchart LR
  W["Monde : core/live/world.ts<br/>présences, recherches, demandes, courses"]
  H["Hôte : core/live/host.ts<br/>reconnaît, diffuse, enregistre"]
  W --- H
  H --- S1["Serveur<br/>WebSocket /v1/live"]
  H --- S2["Téléphone seul<br/>ville de simulation"]
  H --- S3["Téléphone de l'organisateur<br/>salon chiffré"]
  S1 --> DB[("PostgreSQL<br/>comptes, courses, factures")]
```

Le **monde** applique les règles et ne connaît ni le réseau ni l'écran. L'**hôte** relie des téléphones à un monde. Seul le transport change d'un cas à l'autre, donc une règle de confidentialité est écrite une fois et vérifiée une fois.

| Hôte | Personnes | Où passent les messages |
|---|---|---|
| Serveur | Comptes réels, dossiers vérifiés | WebSocket, avec la session du compte |
| Simulation | 42 chauffeurs et 150 clients virtuels | Nulle part : tout reste dans le téléphone |
| Salon d'essai | De vrais téléphones, sans compte | Un relais public, qui transporte des messages chiffrés |

Un identifiant de simulation commence par `s-`. Le monde réel refuse d'en accueillir un, et l'inverse aussi : `join` lève une erreur. Les deux mondes n'ont ni la même mémoire, ni la même base, ni la même adresse.

## Statuts

**Client.** Être connecté, chercher, demander et rouler sont quatre situations distinctes.

```mermaid
stateDiagram-v2
  [*] --> présent
  présent --> recherche : destination choisie
  recherche --> présent : effacée, ou 10 min
  recherche --> demande : envoyée
  demande --> recherche : refus, silence ou retrait
  demande --> course : un chauffeur prend
  course --> présent : terminée
  course --> recherche : le chauffeur rend la course
```

**Chauffeur.** Hors ligne, libre, en retour, en approche, sur place, en course, en pause. Un retour ouvert pendant une course se propose déjà, depuis l'arrivée de cette course.

**Course.** Approche, sur place, à bord, attente devant la porte, terminée ou annulée.

Un ordre qui ne correspond pas à la situation est refusé avec une phrase. Le monde traite un ordre à la fois : deux chauffeurs qui prennent la même demande sont départagés par l'ordre d'arrivée, et le second lit « Un confrère vient de la prendre ».

## Messages

Texte JSON, 4 Ko au plus dans le sens du téléphone vers l'hôte. Chaque message est relu champ par champ dans `core/live/check.ts` ; un champ hors limites fait rejeter le message entier.

| Sens | Message | Contenu |
|---|---|---|
| Vers l'hôte | `hello` | Version du protocole, session, rôle souhaité, position éventuelle |
| | `position` | Point et cap |
| | `frame` | Tuiles visibles à l'écran, neuf au plus |
| | `order` | Une action et son numéro unique |
| | `call` | Une opération d'un pilier et ses données |
| | `ping` | Signe de vie, quand le transport n'en donne pas |
| Vers le téléphone | `welcome` | Identifiant, monde, réglage d'affichage |
| | `city` | Contenu des tuiles qui ont changé |
| | `me` | Ma situation : propositions, demande, course, journée |
| | `reply` | Réponse à un ordre, avec la raison d'un refus |
| | `result` | Réponse à une opération, ou son erreur |
| | `bye` | Fin de connexion, avec la raison |

`city` est le même pour tous ceux qui regardent la même tuile avec le même rôle. Il est écrit une fois et envoyé à tous. `me` ne part que s'il a changé. Un tracé de rue ne voyage qu'une fois par connexion, ensuite son numéro suffit (`lines.ts`).

## Position d'une voiture

Le rythme dépend de l'usage qui en est fait (`cadence.ts`).

| Situation | Envoi au plus | GPS précis |
|---|---|---|
| Client présent ou en recherche | Toutes les 60 s | Non |
| Client qui attend sa voiture | Toutes les 6 s | Oui |
| Client à bord | Toutes les 45 s, la voiture fait foi | Non |
| Client à bord, chauffeur silencieux | Toutes les 4 s | Oui |
| Chauffeur libre ou en retour | Toutes les 15 s | Non |
| Chauffeur en approche | Toutes les 2 s | Oui |
| Chauffeur avec un client | Toutes les 4 s | Oui |
| Chauffeur hors ligne ou en pause | Aucun | Non |

Un téléphone immobile n'envoie qu'un signe de vie toutes les 20 secondes. Entre deux nouvelles, l'écran anime le déplacement.

**Âge.** Au-delà de 15 secondes, le client de la course lit l'âge de la dernière position. Au-delà de 45, la voiture quitte la carte et les propositions. Une course en cours ne s'arrête jamais pour cette raison.

**Relais.** À bord, quinze secondes sans nouvelles du chauffeur suffisent pour que le téléphone du passager donne la position de la course. La veille du trajet, l'heure d'arrivée et la page du proche continuent. La voiture reprend la main dès que son téléphone revient.

**Vraisemblance.** Un saut qui suppose plus de 200 km/h est ignoré et inscrit au journal.

## Demandes et retours

Pour chaque chauffeur proche, le monde calcule les minutes à vide que la course ajoute à son retour :

`approche + fin du retour − retour seul`

Le chauffeur est proposé si ce détour reste sous la limite qu'il a choisie et si le client attend moins de 15 minutes. Trois propositions au plus, dont une voiture qui vient exprès s'il y en a une : le client garde le choix entre prix et délai. Le prix est calculé par l'hôte, jamais par le téléphone.

La personne choisie a 30 secondes pour répondre. Une demande ouverte à tous reste publiée 10 minutes. Sans réponse, le client reprend la main avant tout changement de personne ou de prix.

**Suggestion de secteur.** Elle rapproche les recherches d'un secteur, le trajet pour s'y rendre et le nombre de confrères libres déjà sur place. Ce dernier terme évite d'envoyer tout le monde au même endroit. Une recherche seule ne justifie pas plus de quatre minutes à vide : l'écran déconseille alors le trajet. Ce seuil est une hypothèse.

## Qui voit quoi

Une donnée non autorisée ne quitte pas l'hôte : `sight.ts` est le seul endroit qui décide de ce qui sort.

**Clients.** Leur position est rangée dans une alvéole de 900 mètres de large. Les simples connectés sont comptés à partir de cinq par alvéole ; en dessous, rien n'est affiché. Une personne qui cherche est comptée seule, parce qu'elle a fait un geste pour l'être. Le lieu exact du rendez-vous est donné au chauffeur qui a accepté. La position vivante du client, dans les 150 derniers mètres seulement.

**Voitures.** Le réglage `ROBERT_DISPLAY` du serveur choisit ce que voit un client avant de réserver.

| Réglage | Ce qui est montré |
|---|---|
| `directions` | Les retours ouverts, sans aucune voiture |
| `network` | En plus, les voitures sans nom ni disponibilité, avec 20 secondes de retard. Valeur par défaut |
| `exact` | La position du moment, pour les taxis ou les pays qui l'autorisent |

Le retard est calculé entre deux mesures, à l'instant exact : une voiture avance d'un pas régulier au lieu de sauter. Celle qui vient de se connecter n'apparaît qu'après 20 secondes. Une voiture disparaît à moins de 280 mètres du départ et de l'arrivée d'une course, et trois minutes encore après la dépose. Le début d'un retour est retiré de son tracé public.

**Conservation.** Les positions vivent en mémoire. Aucune n'est écrite en base ni dans le journal, ce que vérifie un essai.

## Veille et sécurité

Le monde garde pour chaque course à bord une veille (`core/safe/watch.ts`). Elle reçoit les mêmes positions que l'écran, pose au plus une question à la fois et inscrit ses faits dans le bilan. L'écran du chauffeur ne reçoit jamais la réponse inquiète du passager ni son alerte : `sight.ts` les retire avant l'envoi.

Une alerte sort du battement régulier : l'hôte la transmet aussitôt, avant les étapes en attente.

## Coupures

Le téléphone réessaie après une demi-seconde, puis une, deux, quatre, huit et quinze, avec une part de hasard pour éviter que mille téléphones reviennent ensemble. Au retour de l'application au premier plan, il réessaie tout de suite.

Chaque ordre porte un numéro. Répété après une coupure, il n'est exécuté qu'une fois et reçoit la même réponse. À la reconnexion, l'hôte renvoie la situation complète.

Une personne sans nouvelle depuis 60 secondes quitte la carte. Deux exceptions : une course en cours, et une demande publiée par quelqu'un que l'on peut prévenir par notification, téléphone verrouillé.

**Redémarrage du serveur.** Chaque étape d'une course est écrite en base avant d'être annoncée. Au démarrage, les courses en cours sont reprises et les deux téléphones les retrouvent.

## Notifications

Trois moments partent aussi par notification chiffrée : le chauffeur arrive, il est là, l'un des deux annule. Elles ne contiennent aucune position. Le serveur les envoie si les deux clés sont configurées et si la personne a donné son accord.

## Salon d'essai

Le téléphone de l'organisateur fait tourner le monde. Les autres le joignent par un relais de messages public, au format MQTT.

- L'invitation, un lien ou un code à photographier, contient la clé publique de l'organisateur et l'adresse du relais.
- Chaque invité négocie une clé avec lui (ECDH P-256), et chaque message est chiffré (AES-GCM). Le relais voit passer des octets, une adresse réseau et des heures.
- L'organisateur garde sa page ouverte. S'il la ferme, le salon s'arrête.
- Un relais personnel remplace les relais publics : son adresse se saisit dans l'écran du salon et voyage dans l'invitation.

Un salon sert à essayer entre proches. Il ne remplace pas le serveur : pas de compte, pas de dossier vérifié, pas de facture.

## Montée en charge

| Mécanisme | Effet |
|---|---|
| Rangement des personnes par cases de 2 km (`nearby.ts`) | Une recherche lit les cases voisines, jamais toute la ville |
| Positions écrites en deux nombres dans leur tuile | Une voiture tient en une trentaine d'octets |
| Ville envoyée à un téléphone sur trois à chaque seconde | Charge égale dans le temps, et trois fois moins de données par téléphone |
| 40 voitures et 20 retours au plus par tuile | Une carte lisible, un forfait mobile épargné |
| Événements regroupés jusqu'au battement suivant | Dix changements dans la seconde ne coûtent qu'un calcul |

Un seul processus tient plusieurs milliers de connexions. Au-delà, le découpage est géographique : une ville, un processus, sans rien en commun sauf les comptes. Ce découpage n'est pas écrit.

## Protection

- La session du compte est vérifiée à l'ouverture ; nom, voiture et droits viennent de la base, jamais du téléphone.
- L'origine de la page est contrôlée : un autre site ne peut pas se connecter au nom de la personne.
- 30 messages par 10 secondes, 4 Ko par message, cinq messages illisibles : au-delà, la connexion ferme.
- Un téléphone trop lent est coupé plutôt que d'accumuler des nouvelles périmées. Il revient avec un état à jour.

## Services extérieurs

| Besoin | Service | S'il ne répond pas |
|---|---|---|
| Fond de carte | OpenFreeMap, données OpenStreetMap | Rues de Paris embarquées dans l'application |
| Itinéraires | Géoplateforme de l'IGN, puis OSRM | Distance estimée, annoncée comme telle |
| Adresses | Géoplateforme, puis Photon | Lieux connus et point posé sur la carte |
| Récit de route | Wikipédia | Pas de récit |

Le second service part quand le premier tarde de plus de 1,2 seconde ou échoue. Un service en panne n'est plus attendu pendant une minute. Aucun ne demande de clé, et chacun se remplace dans `core/adapters/`.
