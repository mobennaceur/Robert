# Stratégie d'expérience

Ce document fixe la navigation, les écrans et le langage visuel de la version 2, en place depuis la version 0.3.0. Les maquettes qui l'ont précédée restent en ligne : [maquettes](https://mobennaceur.github.io/Robert/maquettes.html). Ce qui est dessiné sans être codé figure dans l'[état des fonctions](ETAT_DES_FONCTIONS.md). Les parcours détaillés se trouvent dans [USER_JOURNEYS.md](USER_JOURNEYS.md).

## Ce que doit ressentir la personne

En ouvrant ROBERT, elle voit sa ville bouger. Elle comprend en trois secondes que des voitures passent près d'elle et où elles vont. Une seule question lui est posée. Tout le reste attend d'être utile.

## Navigation

La version précédente comptait 33 adresses d'écran et deux barres d'onglets. La nouvelle en compte une seule : la carte, toujours présente. Un panneau unique occupe le bas de l'écran, et son contenu suit la situation.

```mermaid
flowchart LR
  subgraph Carte["La carte, toujours là"]
    direction LR
    A["Où aller"] --> B["Avec qui"] --> C["Approche"] --> D["Rencontre"] --> E["À bord"] --> F["Porte fermée"]
    F --> A
  end
  M["Mon visage"] -.-> R["Mes trajets"]
  M -.-> P["Mes préférences"]
  M -.-> W["Mon activité"]
  Carte --- M
```

Trois points restent fixes en haut : la marque, remplacée par un retour quand un écran est ouvert ; l'étiquette du monde, simulation ou salon d'essai ; le visage de la personne, qui ouvre ses trajets, ses réglages et « Mon activité ». Factures, tarif, dossier et clientèle vivent là, hors du parcours de conduite.

**Aucun compte pour essayer.** La simulation s'ouvre sans rien demander, et un salon d'essai demande un prénom. Avec un serveur, la carte réelle demande de se connecter ; un chauffeur dont le dossier n'est pas vérifié ne peut pas se mettre en ligne, et l'écran lui dit pourquoi.

## Le ruban, seul langage visuel

Le monogramme est fait de rubans parallèles. Dans l'application, chaque ruban est un trajet.

- **Chaud**, de l'ambre au magenta : le trajet du client.
- **Froid**, du cyan au violet : la direction du chauffeur.
- **Réunis** : les deux couleurs se mêlent quand le client est à bord.
- **Départ estompé** : la direction est connue, la position ne l'est pas. C'est l'état de toutes les voitures avant une réservation.
- **Départ franc, arrivée ronde** : la même forme sert aux rubans, aux boutons, aux étiquettes et à la ligne choisie. Elle indique le sens sans flèche.

Le bord supérieur du panneau est lui aussi un ruban. Il s'allume à mesure que le trajet avance.

## Les écrans du client

![Ouverture, offres, approche et rencontre](images/v2/client-1.webp)

**À l'ouverture**, une phrase dit ce qui se passe : combien de chauffeurs rentrent à vide autour. En dessous, une question et les lieux habituels.

**Une fois la destination choisie**, la carte cadre le trajet et les autres directions s'effacent. Trois propositions au plus, la moins chère d'abord. Chacune dit une chose : « sur sa route vers Pantin » ou « vient exprès ».

**Pendant l'approche**, un seul nombre domine, en chiffres-rubans. La carte s'incline et suit la voiture.

**Quand la voiture est là**, l'écran entier devient un signal que le chauffeur affiche aussi.

![À bord, porte fermée, lieu partenaire](images/v2/client-2.webp)

**À bord**, la caméra passe derrière la voiture. Le panneau raconte ce que l'on voit à droite ou à gauche, quand Wikipédia connaît un lieu sur la route. Chaque étape du trajet donne un lieu, le plus parlant ; stations, simples rues, accidents, crimes et décès sont écartés.

**À l'arrivée**, le chauffeur attend la confirmation que la porte est fermée.

## Les écrans du chauffeur

![Activité autour, demande, escale, journée](images/v2/chauffeur.webp)

**En ligne**, il voit la ville en alvéoles et quatre nombres : connectés, cherchent, demandent, en route. Il touche un nombre pour n'afficher que cet état.

**Une demande** montre d'abord le gain net, puis l'effet sur son heure de travail. Passer n'a aucune conséquence, et le bouton le dit.

**Entre deux courses**, le panneau propose le secteur où attendre a le plus de sens, et combien de confrères y sont déjà.

**Sa journée** se lit comme un ruban continu, trajets à vide compris.

## Ce qui est commun, ce qui diffère

| | Client | Chauffeur |
|---|---|---|
| Carte, panneau, rubans, chiffres | Identiques | Identiques |
| Couleur dominante | Chaude | Froide |
| Question posée par le panneau | Où allez-vous ? | Que vaut la minute qui vient ? |
| Caméra au repos | Sa rue et les directions proches | Son secteur et la demande |
| Taille des cibles | 44 points au moins, 60 pour l'action principale | Identique |
| Annonce | Deux notes quand le chauffeur accepte, puis arrive | Trois notes à chaque demande |

## Gestes

- Toucher l'étiquette d'un retour ou d'un lieu en fait la destination.
- Un appui long sur la carte choisit un point sans adresse.
- Toucher un nombre, côté chauffeur, isole ces personnes sur la carte.
- Déplacer la carte arrête le suivi ; une flèche y ramène. Un trajet commencé ne se perd pas.

Aucune action de conduite n'exige deux gestes : un panneau, un bouton principal. Une demande qui s'ouvre sous le doigt ne peut pas être acceptée par erreur, le bouton attend sept dixièmes de seconde.

## Mouvement

Le mouvement donne une information ou n'existe pas. Des impulsions claires parcourent les rubans dans le sens de la marche. Les voitures glissent entre deux positions reçues. La caméra se déplace en une seconde quand la situation change. Avec « Réduire les animations », tout devient fixe et reste compréhensible.

## Jour et nuit

![Version de jour](images/v2/jour.webp)

L'application suit l'heure du soleil à Paris, ou le choix de la personne. La nuit reprend l'image de référence. Le jour garde les rubans au premier plan, sur une ville claire lisible en plein soleil.

## Typographie, formes et valeurs

Deux polices libres : Red Hat Display pour les titres et les prix, Figtree pour le texte. Les chiffres-rubans, dessinés pour ROBERT, sont réservés au nombre le plus important de l'écran : minutes, heure d'arrivée ou gain.

| Rôle | Nuit | Jour |
|---|---|---|
| Fond de carte | `#0B0F24` | `#EBEAF6` |
| Panneau | `#0F142C` | `#FFFFFF` |
| Texte, texte second | `#FFFFFF`, `#B9BDDA` | `#10142E`, `#51567F` |
| Ruban chaud | `#FFB02E` `#FE8A3C` `#FD4A8C` `#FC08C6` | identique |
| Ruban froid | `#1FC2FF` `#2F8BF5` `#5B50E6` `#8A35DE` | identique |
| Eau | `#0C2A63` | `#A9CFF8` |

Aucune majuscule d'habillage, aucune boîte dans une boîte, aucune ombre décorative.

## Quand il n'y a rien à montrer

- **Aucune voiture réelle.** L'écran le dit, et la demande peut être publiée. Aucune voiture fictive ne comble le vide.
- **Position refusée.** La carte s'ouvre sur Paris et demande d'où partir.
- **Réseau perdu.** Une ligne l'annonce, le trajet en cours reste, l'âge de la dernière position s'affiche.
- **Fond de carte absent.** Les rues de Paris embarquées continuent de guider. Sans accélération graphique, un plan dessiné par l'application prend la place.

## Le monde de simulation

Un essai sans utilisateurs a besoin de voitures. La simulation est un monde séparé : elle tourne dans le téléphone, avec le même moteur que le réel et ses propres identifiants, sans serveur ni base. L'étiquette « Simulation » reste affichée en permanence, sur fond rayé, et aucune donnée ne passe d'un monde à l'autre.

## Mesures

L'expérience est jugée sur quatre temps, relevés pendant le test : de l'ouverture à la première compréhension, de l'ouverture à la demande, de l'acceptation à la rencontre, de l'arrivée à la porte.
