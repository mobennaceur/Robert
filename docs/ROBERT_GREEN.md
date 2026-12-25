# ROBERT GREEN

Chaque trajet porte son bilan carbone. Il sert au client pour choisir, au chauffeur pour progresser, à une entreprise pour son bilan annuel.

Méthode de calcul : [CARBON_CALCULATION.md](CARBON_CALCULATION.md). État de chaque fonction : [ETAT_DES_FONCTIONS.md](ETAT_DES_FONCTIONS.md).

## Avant, pendant, après

| Moment | Ce que voit le client | Ce que voit le chauffeur |
|---|---|---|
| Choix | Émissions prévues de chaque proposition, au dixième de kilo, tri « Plus propre », points gagnés | Points de la course |
| Trajet | Émissions prévues | |
| Arrivée | Bilan, comparaison, points, puis le calcul ligne par ligne | Bilan et points |
| Ensuite | Mois, année, défi collectif, export | Niveau, critères manquants, semaines, mois, rang, mesuré à côté de l'estimé |

**Un tri qui se vérifie.** « Moins cher », « Plus propre » et « Mieux conduit » rangent les voitures sur la valeur affichée, sans pondération cachée. À égalité, la moins chère passe devant. Avant la course, une prévision au gramme serait une fausse précision : deux voitures électriques à 80 et 88 g s'affichent toutes deux à 0,1 kg, et le prix les départage. Le bilan d'arrivée, lui, donne le résultat du calcul.

## Niveaux du chauffeur

Calculés sur 90 jours glissants, à partir des seules courses enregistrées. Code : [`core/green/levels.ts`](../core/green/levels.ts).

| Niveau | Grammes par km avec client | Distance | Sans échappement | À vide |
|---|---|---|---|---|
| Starter | | | | |
| Silver | 200 au plus | 300 km | | |
| Gold | 110 au plus | 600 km | | |
| Elite | 25 au plus | 1 000 km | 95 % | 35 % au plus |

- Au-dessus de Starter, l'énergie de la voiture doit avoir été contrôlée sur la carte grise par une personne (`ops.vehicle`).
- Rien ne s'achète : ni points, ni argent, ni compensation ne changent un niveau.
- Le niveau Elite demande aussi peu de kilomètres à vide. Une voiture électrique qui tourne à vide n'y accède pas.
- Le rang compare les grammes au kilomètre des chauffeurs à plus de 100 km sur 90 jours. Aucun nom n'est montré, et rien ne s'affiche sous cinq chauffeurs.

## Client

Points doublés au kilomètre dans une voiture sans échappement, missions du mois, défi collectif. Le défi compte les kilomètres sans échappement de tous les clients ; son objectif dépasse de 10 % le mois précédent. Règles et financement : [REWARDS_ENGINE.md](REWARDS_ENGINE.md).

## Entreprises

`green.report` rend le bilan d'une période par voyageur, véhicule, énergie et mois, avec un fichier CSV. Une ligne par trajet : date, voyageur, distances, énergie, base de consommation, émissions directes et amont, méthode. Le bilan d'émissions d'une entreprise range ces trajets dans ses déplacements professionnels.

L'écran « Bilan » d'un compte entreprise montre la période choisie : émissions à l'échappement et à la production, grammes par kilomètre de voyage, mois par mois, par énergie, par voyageur. Il chiffre aussi le seul levier que tient l'entreprise : ce que les trajets thermiques et hybrides auraient émis en voiture électrique. Un réglage de réservation ne retient que ces voitures.

Le bilan est compris dans le service aujourd'hui. Une version payante, avec un suivi plus poussé, se définira avec les premières entreprises.

## Données et opérations

| Donnée | Provenance | Table |
|---|---|---|
| Distance avec client | Trajet calculé, ou suivi en direct | `ride.distance_m` |
| Distance à vide | Position du chauffeur entre l'accord et la prise en charge | `ride.empty_m` |
| Énergie, consommation, compteur | Fiche du véhicule | `vehicle` |
| Pleins et recharges | Saisis par le chauffeur | `expense` |
| Bilan | Calculé à l'arrivée, jamais recalculé ensuite | `ride.carbon` |

| Opération | Rôle |
|---|---|
| `green.client`, `green.driver`, `green.ride`, `green.report` | Lecture |
| `green.vehicle` | Fiche énergie du véhicule |
| `ops.green`, `ops.vehicle` | Plateforme entière, contrôle d'une carte grise |

Détail des entrées et sorties : [API.md](API.md).

## Limites

- Les kilomètres à vide d'une course réservée à l'avance viennent de l'agenda, pas du GPS.
- Le bilan d'une entreprise ne couvre que ses trajets faits ici.
- Le nombre de passagers vaut un pour un départ immédiat : la carte ne le demande pas encore.
- Les consommations des voitures de la simulation sont indicatives. Facteurs et calculs sont ceux du service.

## Fiche

| Point | Réponse |
|---|---|
| Données | Distance avec client et à vide, énergie, consommation, pleins et recharges, passagers |
| Provenance | Itinéraire, position du chauffeur, fiche du véhicule, saisies, facteurs réglementaires |
| Calcul | Énergie consommée × facteur, à l'échappement puis à la production ; détail dans [CARBON_CALCULATION.md](CARBON_CALCULATION.md) |
| Règles | Estimé, évité et mesuré séparés ; niveaux sur 90 jours ; carte grise contrôlée ; bilan figé à l'arrivée |
| API | `green.*`, `ops.green`, `ops.vehicle` |
| Traitement | Bilan écrit à la fin de chaque course, niveau recalculé, défi relu par le travail périodique |
| Interfaces | Propositions, fin de trajet, calcul, onglet Green des deux côtés, « Bilan » d'une entreprise |
| Essais | `pillars.test.ts`, `town.test.ts`, `test_pillars.py`, `test_screens.py` |
| Limites | Section « Limites » ci-dessus |
| Statut | [ETAT_DES_FONCTIONS.md](ETAT_DES_FONCTIONS.md#green) |

## Dépendances

Aucune. Le calcul se fait dans le téléphone comme sur le serveur, sans service extérieur ni coût.

## L'essayer

1. Ouvrir l'application, toucher « Essayer Green, Safe et Rewards, pas à pas ».
2. Lancer le trajet, trier par « Plus propre », choisir une voiture à éclair.
3. À l'arrivée, « Voir le calcul ». L'onglet Green contient le trajet, l'onglet Rewards ses points.

Essais automatiques : `test/core/pillars.test.ts`, `test/core/town.test.ts`, `test/e2e/test_pillars.py`.
