# Calcul des émissions

Méthode `ges-1`. Chaque bilan enregistré porte ce numéro : si la méthode change, les anciens bilans gardent la leur.

Code : [`core/green/factors.ts`](../core/green/factors.ts) pour les valeurs, [`core/green/carbon.ts`](../core/green/carbon.ts) pour les calculs. Aucune autre partie du code ne contient un facteur d'émission.

## Trois chiffres qui ne s'additionnent jamais

| Nature | D'où elle vient | Où elle s'affiche |
|---|---|---|
| **Estimées** | Distance roulée × consommation × facteur | Bilan d'un trajet, tableaux de bord |
| **Mesurées** | Énergie réellement achetée × facteur, sur une période | Tableau de bord du chauffeur, à côté de l'estimation |
| **Évitées** | Estimation du scénario de référence moins estimation du trajet | Toujours avec les mots « par comparaison » |

Le code interdit le mélange : `footprint()` rend les deux premières lignes d'un trajet, `measured()` ne prend que des achats d'énergie, et aucune fonction ne les additionne.

## Le calcul d'un trajet

1. **Distance** = kilomètres avec le client + kilomètres à vide pour venir le chercher. Le vide appartient à la course.
2. **Énergie** = distance × consommation ÷ 100.
3. **À l'échappement** = énergie × facteur direct.
4. **Pour produire l'énergie** = énergie × facteur amont.
5. **Par personne** = total ÷ passagers, seulement si la course en transporte plusieurs.

Exemple vérifiable : 8 km avec client, 2 km à vide, voiture électrique homologuée à 16 kWh. Consommation retenue 16 × 1,2 = 19,2 kWh. Énergie 10 × 19,2 ÷ 100 = 1,92 kWh. Échappement 0 g. Production 1,92 × 48 = 92 g. La même distance en voiture à essence moyenne : 10 × 6,7 ÷ 100 × 2,79 = 1 869 g.

## Consommation retenue

Par ordre de confiance. L'écran dit toujours laquelle a servi.

| Base | Condition | Marge annoncée |
|---|---|---|
| Achats d'énergie du chauffeur | Trois pleins ou recharges avec compteur, sur 300 km au moins | 5 % |
| Valeur d'homologation, majorée de 20 % | Certificat de conformité recopié | 15 % |
| Moyenne de la catégorie | Rien d'autre | 30 % |

La majoration de 20 % est celle que l'arrêté impose aux taxis et aux VTC. Les marges de 5, 15 et 30 % sont des ordres de grandeur retenus par le projet ; elles demandent à être confirmées sur de vrais relevés.

## Facteurs, en kg de CO₂ équivalent

| Énergie | Unité | Échappement | Production | Total |
|---|---|---|---|---|
| Électricité, France | kWh | 0 | 0,048 | 0,048 |
| SP95-E10 | litre | 2,22 | 0,55 | 2,77 |
| SP95 ou SP98 | litre | 2,26 | 0,53 | 2,79 |
| Superéthanol E85 | litre | 0,37 | 1,09 | 1,46 |
| Gazole | litre | 2,51 | 0,66 | 3,17 |
| GPL | litre | 1,60 | 0,26 | 1,86 |

Source : arrêté du 10 avril 2012, [annexe I](https://aida.ineris.fr/node/27325), modifiée par l'arrêté du 26 avril 2017. Majoration : [article 3, II](https://aida.ineris.fr/node/27326). Obligation d'informer le client : [article L. 1431-3 du code des transports](https://www.ecologie.gouv.fr/politiques-publiques/information-ges-prestations-transport).

**Écart connu.** La Base Empreinte de l'ADEME donne une valeur plus récente pour l'électricité, proche de 52 g par kWh pour 2024. Le texte réglementaire reste à 48 g. L'application suit le texte ; changer la valeur tient en une ligne et un nouveau numéro de méthode.

## Scénario de référence

La voiture à essence moyenne en circulation en France, 6,7 litres aux 100 km (CCFA d'après le SDES, [édition 2025](https://ccfa.fr/wp-content/uploads/2026/05/CCFA-2025-FR-53-54.pdf)), pour la même distance, à vide compris. Ce choix est prudent : il ne compare pas à un gros véhicule, et il ne prétend pas que la personne aurait pris sa voiture.

## Ce qui n'est pas compté

- La fabrication de la voiture et de sa batterie. La loi ne la demande pas ; l'écran « Comment c'est calculé » le dit.
- Les kilomètres de positionnement entre deux courses. Ils n'appartiennent à aucun client. Ils apparaissent dans les émissions mesurées, et l'écran explique l'écart.
- Le chauffage et la climatisation, qui ne se voient que dans les achats d'énergie.
- Une compensation carbone. Elle ne change aucun chiffre et aucun niveau.
