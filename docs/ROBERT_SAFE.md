# ROBERT SAFE

La course est suivie pendant qu'elle se fait. Un écart devient une question, puis une information au proche qui suit. Rien n'est décidé contre personne sans une personne pour le décider.

Architecture, menaces et données : [SAFETY_ARCHITECTURE.md](SAFETY_ARCHITECTURE.md). État de chaque fonction : [ETAT_DES_FONCTIONS.md](ETAT_DES_FONCTIONS.md).

## Veille du trajet

Le moteur [`core/safe/watch.ts`](../core/safe/watch.ts) compare la position reçue au trajet prévu.

| Situation | Seuil | Ce que lit le passager |
|---|---|---|
| Arrêt inattendu | Immobile 4 min dans un rayon de 45 m, à plus de 160 m du départ et de l'arrivée | « La voiture est arrêtée depuis 4 minutes » |
| Détour | À plus de 220 m du trajet pendant 40 s, avec 700 m de plus | « Le trajet n'est plus celui qui était prévu : 1,8 km de plus » |
| Pas de progression | Moins de 200 m gagnés vers l'arrivée en 7 min | « La voiture roule mais n'approche plus de l'arrivée » |
| Plus de nouvelles | Aucune position depuis 2 min | « Plus aucune nouvelle de la voiture » |
| Descente ailleurs | À plus de 350 m de la destination | « C'était voulu ? », après la course |

Les seuils sont des points de départ. Un bouchon parisien dure souvent trois minutes : la question de l'arrêt vient après. Ils demandent un réglage sur de vraies courses.

**Déroulement d'une vérification**

1. Le passager reçoit la question. Le chauffeur reçoit la sienne, neutre : « Votre voiture est arrêtée. Que se passe-t-il ? »
2. Le chauffeur répond d'un geste : bouchon, travaux, demande du passager, pause, itinéraire, réseau, autre. Le passager lit la réponse.
3. Sans réponse du passager en 75 s, la question revient une fois.
4. Sans réponse à nouveau, la page du proche l'écrit.
5. « Ça ne va pas » ouvre l'aide. Le chauffeur ne voit rien de cette réponse.

La même question ne revient pas avant douze minutes. Un détour accepté devient la référence : la question ne revient que si le trajet s'allonge encore de 700 m. Le prix ne change jamais à cause d'un détour.

## Relais du passager

Un téléphone de chauffeur se tait souvent : écran éteint, guidage ouvert dans une autre application, batterie. À bord, les deux téléphones sont dans la même voiture. Au bout de quinze secondes sans nouvelles, celui du passager donne la position : le suivi, la veille et la page du proche continuent. L'écran l'indique.

Une course ne dépend donc plus du seul téléphone du chauffeur, y compris si quelqu'un l'éteint volontairement. À l'approche, avant la montée à bord, ce relais n'existe pas.

## Partage

Un lien, ouvert par un proche sans compte ni installation. Il montre la voiture, sa plaque, le prénom du chauffeur, la progression, l'heure d'arrivée, un écart, une alerte. Il ne montre ni le prix, ni un numéro de téléphone, ni un autre trajet. Il s'éteint trente minutes après l'arrivée, ou dès que la personne le coupe.

Si aucun relais ne répond, l'écran le dit, montre le message qui part sans lien et propose de réessayer.

Les messages partent du téléphone de la personne : SMS, WhatsApp ou tout autre moyen. Les numéros des proches restent dans ce téléphone.

## Demander de l'aide

Le bouclier est présent sur tous les écrans, pour le client et pour le chauffeur.

- « Je suis en danger » demande un appui long de 1,2 s, contre l'alerte de poche. « Je ne suis pas à l'aise » demande un simple toucher.
- L'alerte enregistre la position et la voiture, s'affiche chez les proches qui suivent, et rejoint la file du pilotage.
- Les numéros officiels sont sous le doigt : 17, 112, 114 par SMS avec un texte prêt, 15.
- L'arrêt demande un code choisi à l'avance. Le même code, dernier chiffre augmenté de un, referme l'écran et laisse l'alerte ouverte chez les proches : il sert à une personne contrainte d'arrêter.

**Ce que l'application dit clairement.** Aucun centre d'appel ne suit les courses. L'application n'appelle jamais les secours à la place de quelqu'un.

## Protection du chauffeur

- Le même bouclier, le même partage, la même veille.
- Avant d'accepter : ancienneté du compte du client et nombre de courses menées à bien. Des faits, jamais une note.
- Refuser ou arrêter une course pour sa sécurité ne change ni le score, ni la place dans les propositions.
- Un client signalé pour agression ou conduite dangereuse ne lui est plus proposé.

## Incidents

Onze catégories dans [`core/safe/incidents.ts`](../core/safe/incidents.ts), chacune avec sa gravité, ses étapes écrites, les pièces utiles et le délai de réponse visé.

| Gravité | Exemples | Première réponse visée | Mise à l'écart immédiate |
|---|---|---|---|
| 4 | Agression, accident | 2 h | Agression |
| 3 | Conduite dangereuse, propos déplacés, passager agressif, voiture différente | 24 h | Oui |
| 2 | Voiture abîmée, course non réglée | 48 h | Course non réglée |
| 1 | Objet oublié, prix contesté, autre | 24 à 48 h | Non |

La course, ses horaires et ses vérifications sont joints d'office. La personne suit son dossier, y répond et y ajoute jusqu'à cinq pièces. La mise à l'écart sépare deux personnes sans dire à l'autre pourquoi. Une suspension, un remboursement ou une transmission à la justice reste la décision d'une personne.

## Opérations

`safe.share`, `safe.unshare`, `safe.watch`, `safe.seen`, `safe.overview`, `incidents.create`, `incidents.add`, `ops.incidents`, `ops.incident`. Détail : [API.md](API.md).

## Dépendances et coûts

| Besoin | Aujourd'hui | Pour aller plus loin | Coût |
|---|---|---|---|
| Message au proche | Messagerie du téléphone | Envoi automatique par un prestataire, port `SmsPort` | Quelques centimes par SMS en France, selon contrat |
| Suivi par lien | Serveur du service, ou relais public chiffré pour les essais | Relais propre | Compris dans l'hébergement |
| Réponse aux alertes | Aucune équipe | Astreinte humaine, interne ou externalisée | À chiffrer avant l'ouverture : c'est le premier coût de Safe |
| Enregistrement sonore | Non prévu | À étudier avec un juriste : il touche les deux personnes | |

## Fiche

| Point | Réponse |
|---|---|
| Données | Positions des deux téléphones, trajet prévu, réponses, alertes, dossiers |
| Provenance | GPS pendant la course, itinéraire de la réservation, gestes des personnes |
| Calcul | Écart au trajet, distance ajoutée, progression, durée d'immobilité et de silence |
| Règles | Une question avant toute alerte ; rien d'inquiétant sur l'écran de l'autre ; aucune décision automatique contre quelqu'un |
| API | `safe.*`, `incidents.*`, `ops.incident`, `ops.incidents` |
| Traitement | Veille en mémoire chez l'hôte, alerte écrite en base avant tout le reste, effacement périodique |
| Interfaces | Bouclier, fil du trajet, onglet Safe, page du proche, file des dossiers du pilotage |
| Essais | `safe.test.ts`, `live.test.ts`, `town.test.ts`, `test_pillars.py`, `test_together.py` |
| Limites | Section suivante |
| Statut | [ETAT_DES_FONCTIONS.md](ETAT_DES_FONCTIONS.md#safe) |

## Limites

- Une application web est suspendue quand l'écran s'éteint. Si les deux téléphones se taisent, le proche voit l'âge de la dernière position.
- Le GPS d'un téléphone se trompe de plusieurs mètres et se tait dans un tunnel. Un silence de deux minutes pose une question ; il n'affirme rien.
- Un relais public ne garantit ni sa présence, ni ses délais. Il sert aux essais. Le service passe par son serveur.
- Les délais de réponse supposent une équipe. Elle n'existe pas tant que le service n'est pas ouvert.

## L'essayer

À bord d'un trajet simulé : onglet Safe, puis « Un détour », « Un arrêt long », « Une perte de réseau », « Le téléphone du chauffeur s'éteint » ou « Une descente trop tôt ». Le moteur ne sait pas que la situation est provoquée. Pour le partage, ouvrir le lien sur un second téléphone pendant le trajet.

Essais automatiques : `test/core/safe.test.ts`, `test/core/live.test.ts`, `test/core/town.test.ts`, `test/e2e/test_pillars.py`.
