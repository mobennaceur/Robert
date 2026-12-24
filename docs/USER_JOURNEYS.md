# Parcours

Chaque parcours donne la situation, les gestes, ce que l'autre personne voit et les cas qui dérapent. Il décrit l'application telle qu'elle fonctionne. Ce qui est seulement dessiné est réuni à la fin.

## Les états

Être connecté ne veut pas dire chercher une voiture. Le système garde les deux notions séparées.

| État du client | Ce qui le déclenche | Ce qu'un chauffeur en voit | Fin |
|---|---|---|---|
| Connecté | L'application est ouverte | Un nombre par secteur, à partir de cinq personnes | Application fermée, ou 60 secondes sans nouvelle |
| Cherche | Il a choisi une destination et compare les propositions | Son secteur, sans identité | Destination effacée, ou 10 minutes |
| Demande | Il a envoyé sa demande | Le secteur, la destination, le gain | Réponse, retrait, 30 secondes pour une personne choisie, 10 minutes pour une demande ouverte à tous |
| En route | Un chauffeur a accepté | Le chauffeur choisi voit le lieu exact ; les autres, un nombre | Fin de course |

| État du chauffeur | Ce qu'un client en voit |
|---|---|
| Hors ligne, en pause | Rien |
| Libre | Une voiture sans nom, 20 secondes en retard ; son délai et son prix quand il cherche |
| En retour | La même chose, et sa direction, départ estompé |
| En approche, sur place, à bord | Sa position exacte, pour le client de la course seulement |

## Client

### Partir maintenant

*Camille est rue des Martyrs et veut aller place de la Bastille.*

1. Elle ouvre ROBERT. La carte se centre sur elle et une phrase annonce onze chauffeurs qui rentrent à vide.
2. Elle touche « Où allez-vous ? » et tape « bastille ». La carte cadre le trajet.
3. Trois propositions. Élodie passe sur sa route dans 4 minutes, pour 17,50 €. Julie, 5 minutes, au même prix. Yasmina vient exprès, pour 24,50 €.
4. Elle touche « Monter avec Élodie ».

Élodie reçoit la demande avec son gain et a 30 secondes pour répondre. Camille lit le compte à rebours et peut se retirer.

**Si Élodie passe ou ne répond pas**, Camille retrouve ses propositions, sans elle. Le prix ne change jamais sans un geste de sa part.

**Demander à tous.** Le lien sous le bouton publie la demande auprès de chaque chauffeur libre à moins de 15 minutes. Elle reste ouverte 10 minutes. Avec un serveur et les notifications activées, le téléphone peut être verrouillé.

### Choisir sur la carte

Trois gestes mènent à une destination sans rien écrire : toucher l'étiquette d'un retour, toucher un lieu qui participe au trajet, ou garder le doigt sur un point de la carte.

### Se retrouver dans la rue

Quand la voiture est là, l'écran devient un signal coloré. Le chauffeur affiche le même. Le client compare la plaque, monte et touche « Je suis à bord ». Dans les 150 derniers mètres, le chauffeur voit où se tient son client.

### Rentrer tard

À l'arrivée, le panneau annonce que le chauffeur attend la porte. Un geste confirme : « Je suis à l'intérieur ». Sans réponse après 2 minutes, le chauffeur est prévenu, puisqu'il est encore le plus proche. « Prévenir un proche » prépare un message avec le nom, la plaque et l'heure d'arrivée, à envoyer depuis le téléphone.

### Aller dans un lieu qui participe

Une étiquette « −8 € » signale un lieu qui prend une part du trajet. La somme est déduite du prix, une fois par jour et par personne, seulement si le trajet y mène. Le chauffeur reçoit son prix entier.

### Quand rien n'est disponible

La carte le dit : aucun retour ouvert près de vous, un chauffeur peut venir exprès. Si personne n'est libre, la demande peut être publiée. L'application n'affiche jamais une voiture fictive dans le monde réel.

### Réserver pour un autre jour

« Mon espace », puis « Réserver pour un autre jour ». La réservation à l'avance garde ses règles, son agenda et ses factures.

## Chauffeur

### Prendre son service

*Nadia rentre le soir à Ivry.*

1. Elle ouvre l'application : la carte montre les secteurs où des personnes sont connectées ou cherchent.
2. Elle touche « Me mettre en ligne ». L'écran reste allumé pendant le service.
3. Quatre nombres s'affichent : connectés, cherchent, demandent, en route. Toucher l'un d'eux n'affiche plus que ces personnes.

### Recevoir une demande

Trois notes montent, la carte se cadre seule et un nombre domine : +12 € nets. En dessous, l'approche, la durée, le détour, et ce que devient son heure, trajets à vide compris. Un bouton prend la course. « Passer, sans conséquence » dit vrai : un refus n'est compté nulle part.

### Ouvrir son retour

Elle touche « Je rentre à Ivry », règle la remise et le détour accepté, puis ouvre. Le ruban apparaît chez les clients, départ estompé. Pendant une course, le retour qui suivra est annoncé depuis l'arrivée prévue.

### Attendre au bon endroit

Sans demande, le panneau propose un secteur : « 3 personnes cherchent à 6 minutes d'ici. Aucun chauffeur libre sur place. » Il rappelle d'attendre hors de la rue et ouvre la liste des parkings. Quand la demande ne paie pas le trajet à vide, il le dit : « Aucun secteur ne vaut le trajet ».

### Conduire

Les boutons Plans, Waze et Google Maps ouvrent le guidage. Une application web s'arrête quand une autre passe devant : le client lit alors l'âge de la dernière position, et le suivi reprend au retour.

### Rendre une course

Un empêchement avant la prise en charge : « Rendre la course ». Le client est prévenu et sa recherche reprend aussitôt, sans ce chauffeur.

### Perdre le réseau

L'écran le dit en une ligne et garde la course. Au retour du réseau, le téléphone envoie ce qui manque, une seule fois. Côté client, l'âge de la position s'affiche au-delà de 15 secondes.

### Finir sa journée

« Ma journée » montre les courses, les retours vendus et la part des kilomètres roulés à vide.

## Essayer à plusieurs, sans serveur

1. L'organisateur touche « Simulation », puis « Essayer avec de vrais téléphones ».
2. Il donne son prénom, choisit client ou chauffeur, et ouvre le salon.
3. Les autres photographient le code affiché, ou ouvrent le lien reçu, et donnent leur prénom.

Chacun apparaît à sa position réelle, avec les règles ci-dessus. L'organisateur garde sa page ouverte.

## Ce qui est vérifié à chaque version

| Parcours | Essai |
|---|---|
| Partir maintenant, se retrouver, rentrer, retrouver son trajet | `test/e2e/test_live.py`, puis l'iPhone simulé |
| Prendre son service, ouvrir son retour, prendre une demande, finir sa journée | `test/e2e/test_live.py`, puis l'iPhone simulé |
| Deux comptes reliés au même serveur, jusqu'à la facture | `test/e2e/test_together.py`, `test/server/live.test.ts` |
| Salon entre deux téléphones, avec un relais local | `test/e2e/test_together.py` |
| Perte de réseau, ordre répété, redémarrage du serveur | `test/core/host.test.ts`, `test/server/live.test.ts` |

## Dessiné, sans code

Les [maquettes](https://mobennaceur.github.io/Robert/maquettes.html) montrent aussi une escale avec une borne libre, la commande vocale en conduite et une descente choisie le long d'un retour. L'application ne les propose pas encore.
