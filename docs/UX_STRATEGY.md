# Stratégie d'expérience

Ce document fixe la navigation, les écrans et le langage visuel de la version 2. Les maquettes animées sont en ligne : [maquettes](https://mobennaceur.github.io/Robert/maquettes.html). Les parcours détaillés se trouvent dans [USER_JOURNEYS.md](USER_JOURNEYS.md).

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

Trois points restent fixes en haut : la marque, qui recentre la carte ; le nom du monde affiché, réel ou simulation ; le visage de la personne, qui ouvre ses trajets, ses préférences et, pour un chauffeur, son activité. Factures, tarif, dossier et clientèle vivent là, hors du parcours de conduite.

**Aucun compte à l'ouverture.** Le prénom et le téléphone sont demandés au moment de monter avec quelqu'un. Un chauffeur présente ses pièces quand il se met en ligne pour la première fois.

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

**À l'ouverture**, une phrase dit ce qui se passe : combien de voitures, combien rentrent à vide. En dessous, une question et les lieux habituels.

**Une fois la destination choisie**, la carte cadre le trajet et les autres directions s'effacent. Trois propositions au plus, la moins chère d'abord. Chacune dit une chose : « est sur sa route » ou « vient pour vous ».

**Pendant l'approche**, un seul nombre domine, en chiffres-rubans. La carte s'incline et suit la voiture.

**À 150 mètres**, l'écran entier devient un signal que le chauffeur affiche aussi.

![À bord, porte fermée, lieu partenaire](images/v2/client-2.webp)

**À bord**, la caméra passe derrière la voiture. Le panneau raconte ce que l'on voit à droite ou à gauche.

**À l'arrivée**, le chauffeur attend la confirmation que la porte est fermée.

## Les écrans du chauffeur

![Activité autour, demande, escale, journée](images/v2/chauffeur.webp)

**En ligne**, il voit la ville en alvéoles et quatre nombres : connectés, cherchent, demandent, en route. Il touche un nombre pour n'afficher que cet état.

**Une demande** montre d'abord le gain net, puis l'effet sur son heure de travail. Passer n'a aucune conséquence, et le bouton le dit.

**Entre deux courses**, la carte propose une escale légale près de la prochaine demande.

**Sa journée** se lit comme un ruban continu, trajets à vide compris.

## Ce qui est commun, ce qui diffère

| | Client | Chauffeur |
|---|---|---|
| Carte, panneau, rubans, chiffres | Identiques | Identiques |
| Couleur dominante | Chaude | Froide |
| Question posée par le panneau | Où allez-vous ? | Que vaut la minute qui vient ? |
| Caméra au repos | Sa rue et les directions proches | Son secteur et la demande |
| Main libre | Les deux | Une seule, puis aucune : la voix prend le relais en conduisant |
| Taille des cibles | 44 points | 60 points |

## Gestes

- Toucher un ruban sélectionne la personne et met à jour le panneau.
- Tirer le panneau vers le haut montre le détail, vers le bas rend la carte.
- Un appui long sur la carte choisit une destination sans adresse.
- La marque ramène toujours à la situation en cours. Un trajet commencé ne se perd pas.

Aucune action de conduite n'exige deux gestes. En roulant, le panneau du chauffeur se réduit à une ligne et un bouton.

## Mouvement

Le mouvement donne une information ou n'existe pas. Des impulsions claires parcourent les rubans dans le sens de la marche. Les voitures glissent entre deux positions reçues. La caméra se déplace en une seconde quand la situation change. Avec « Réduire les animations », tout devient fixe et reste compréhensible.

## Jour et nuit

![Version de jour](images/v2/jour.webp)

L'application suit l'heure du soleil à l'endroit où se trouve la personne, ou le réglage du téléphone. La nuit reprend l'image de référence. Le jour garde les rubans au premier plan, sur une ville claire lisible en plein soleil.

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

- **Aucune voiture réelle.** Le dire : « Personne n'est encore en ligne ici ». Proposer d'être prévenu ou de voir la simulation.
- **Position refusée.** La carte s'ouvre sur la ville choisie ; un appui long place le départ.
- **Réseau perdu.** Les voitures pâlissent, l'heure de la dernière position s'affiche, le trajet en cours reste.
- **Fond de carte absent.** Les rues embarquées ou les rubans seuls continuent de guider.

## Le monde de simulation

Un essai sans utilisateurs a besoin de voitures. La simulation est un monde séparé : autre moteur, autre base, autre adresse de connexion. L'étiquette « Simulation » reste affichée en permanence, sur fond rayé, et aucune donnée ne passe d'un monde à l'autre.

## Mesures

L'expérience est jugée sur quatre temps, relevés pendant le test : de l'ouverture à la première compréhension, de l'ouverture à la demande, de l'acceptation à la rencontre, de l'arrivée à la porte.
