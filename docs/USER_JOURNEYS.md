# Parcours

Chaque parcours donne la situation, les gestes, ce que l'autre personne voit et les cas qui dérapent. Les écrans correspondants sont dans les [maquettes](https://mobennaceur.github.io/Robert/maquettes.html).

## Les états

Être connecté ne veut pas dire chercher une voiture. Le système garde les deux notions séparées.

| État du client | Ce qui le déclenche | Ce qu'un chauffeur en voit | Fin |
|---|---|---|---|
| Connecté | L'application est ouverte | Un nombre par alvéole, à partir de cinq personnes | Application fermée, ou 60 secondes sans nouvelle |
| Cherche | Il a choisi une destination et consulte les propositions | Son alvéole, sans identité | Destination effacée, ou 10 minutes |
| Demande | Il a envoyé sa demande | L'alvéole, la destination, le gain | Réponse, annulation, ou 3 minutes |
| En route | Un chauffeur a accepté | Le chauffeur choisi voit le point exact ; les autres, rien | Fin de course |

| État du chauffeur | Ce qu'un client en voit |
|---|---|
| Hors ligne | Rien |
| Libre, hors de la rue | Son délai et son prix, quand il cherche |
| Rentre, direction ouverte | Sa direction, départ estompé |
| En approche, sur place, à bord | Sa position exacte, pour le client de la course seulement |
| Pause | Rien |

## Client

### Partir maintenant

*Camille sort du travail rue des Martyrs et veut aller place d'Italie.*

1. Elle ouvre ROBERT. La carte se centre sur elle, une phrase annonce sept retours autour.
2. Elle touche « Où allez-vous ? » et choisit « Place d'Italie ». La carte cadre le trajet.
3. Trois propositions : Nadia rentre à Ivry et passe dans 7 minutes pour 19,50 €. Karim arrive en 4 minutes pour 28 €. Sofia, connue de Camille, demande 31 €.
4. Elle touche « Monter avec Nadia ». Si c'est sa première course, son prénom et son téléphone sont demandés ici.

Trois gestes et une dizaine de secondes, une fois connue. Nadia reçoit la demande avec son gain et a 30 secondes pour répondre.

**Si Nadia ne répond pas**, la demande passe à la proposition suivante avec l'accord de Camille : « Nadia n'a pas répondu. Karim arrive en 5 minutes pour 28 €. » Le prix ne change jamais sans ce geste.

### Monter sur une direction

*Il voit un ruban qui va vers chez lui.*

Il touche le ruban. Le panneau affiche la personne, l'heure de passage et une question : « Jusqu'où ? ». Le lieu proposé est le plus proche de sa maison sur ce trajet. Un geste valide, un autre ajuste.

### Ouvrir sans voiture autour

La carte affiche la ville réelle et dit : « Personne n'est encore en ligne ici ». Deux suites : être prévenu quand trois directions s'ouvrent dans ce quartier, ou regarder la simulation. L'application n'affiche jamais de voiture fictive dans le monde réel.

### Se retrouver dans la rue

À 150 mètres, le téléphone vibre et l'écran devient un signal coloré. Nadia voit le même sur le sien. Les deux positions exactes se partagent jusqu'à la montée. Un bouton appelle, un autre dit « je traverse ».

### Rentrer tard

À l'arrivée, le panneau annonce que Nadia attend la porte. Camille touche « Je suis rentrée » : Nadia repart, la sœur de Camille est prévenue. Sans réponse après 2 minutes, le proche choisi reçoit un message avec l'heure et l'adresse d'arrivée.

### Aller dans un lieu qui paie

Une étiquette « moins 8 € » apparaît près du trajet. Elle ouvre le lieu, l'heure et ce qu'il prend en charge. L'accord est donné une fois, et une page montre ensuite ce que chaque lieu a payé.

### Réserver pour demain

La même question accepte une heure : « demain 8 h ». Le chauffeur attitré est proposé en premier, avec les règles de réservation de la version précédente.

## Chauffeur

### Prendre son service

*Nadia monte dans sa voiture à Ivry, à 13 heures.*

1. Elle ouvre l'application : la carte montre son secteur, en froid.
2. Elle glisse « En ligne ». Son téléphone reste allumé tant qu'elle roule.
3. Quatre nombres s'affichent. Elle touche « cherchent » pour ne voir que ces zones.

Elle garde ses autres applications ouvertes. ROBERT ne lui reproche ni l'attente ni un refus.

### Recevoir une demande

Un son court, une carte qui se cadre seule, un nombre : +19 € nets. En dessous : 9 minutes de détour, son heure passe de 27 à 41 €. Elle dit « je prends » ou touche le bouton. Passer n'affiche aucun reproche et n'est compté nulle part.

### Ouvrir son retour

Pendant une course vers la place d'Italie, le panneau propose : « Après, vous rentrez à Ivry ? ». Elle accepte d'un geste. La remise et le détour maximal sont ceux de la dernière fois. Le ruban apparaît chez les clients, départ estompé, avec l'heure de passage prévue.

### Attendre

Course terminée, aucune demande. La carte propose un parking à 4 minutes, avec une borne libre et le nombre de personnes qui cherchent autour. Elle y va, le guidage s'ouvre dans son application habituelle.

### Perdre le réseau

Dans un tunnel, la connexion tombe. L'application le dit en une ligne, garde la course en cours et enregistre les gestes. Au retour du réseau, elle envoie ce qui manque, une seule fois. Côté client : « Dernière position il y a 40 secondes », puis la voiture reprend sa place.

### Finir sa journée

Le ruban de la journée montre les courses, les retours vendus et les trajets à vide. Un nombre compte plus que les autres : les kilomètres à vide, comparés au même jour de la semaine passée.

## Ce qui est vérifié à chaque version

Les parcours « Partir maintenant », « Recevoir une demande », « Se retrouver », « Perdre le réseau » et « Rentrer tard » sont joués automatiquement, avec deux téléphones reliés au même serveur.
