# Moteur de récompenses

Un seul moteur pour le client et pour le chauffeur. Chaque point porte sa raison et la course qui l'a produit. Un avantage n'est remis que si l'argent pour le payer est déjà dans la cagnotte.

Code : [`core/rewards/`](../core/rewards/). État de chaque fonction : [ETAT_DES_FONCTIONS.md](ETAT_DES_FONCTIONS.md).

## Un point n'est pas de l'argent

Il ne s'achète pas, ne se vend pas, ne se transmet pas et ne se rembourse pas. Il expire douze mois après avoir été gagné. L'écran sépare toujours le solde de points et les montants en euros.

## Gagner

| Raison | Points | Client | Chauffeur |
|---|---|:-:|:-:|
| Distance avec client | 1 par km | oui | oui |
| Sans émission à l'échappement | 1 par km | oui | oui |
| Sous 130 g de CO₂e par km | 0,4 par km | oui | oui |
| Retour partagé | 0,5 par km | oui | oui |
| Conduite Advanced, Expert, Elite | 0,2, 0,4, 0,6 par km | | oui |
| Voiture arrivée à l'heure annoncée, à deux minutes près | 2 | | oui |
| Client à bord dans les trois minutes | 1 | oui | |
| Réponse à une vérification du trajet, explication du chauffeur | 2 | oui | oui |
| Porte refermée : le chauffeur attend, le client confirme | 1 | oui | oui |
| Mission du mois | 10 à 60 | oui | oui |
| Défi collectif atteint | 25 | oui | |

Le service et la sécurité se lisent dans l'horaire de la course. Aucun avis donné par quelqu'un n'entre dans le calcul. Une réponse inquiète rapporte autant qu'une réponse rassurante : signaler un doute ne doit rien coûter.

Pour une réservation à l'avance, l'heure annoncée est celle du rendez-vous. Après un redémarrage du serveur pendant l'approche, la ponctualité de la course n'est pas jugée et ne rapporte rien.

Au plus 60 points par course et par personne. Une entreprise ne gagne pas de points : ils iraient à une autre personne que le voyageur.

## Missions du mois

| Personne | Mission | Points | Ce qu'elle apporte |
|---|---|---:|---|
| Client | Deux trajets en voiture électrique | 20 | Demande orientée vers les voitures propres |
| Client | Trente kilomètres sans échappement | 30 | Idem |
| Client | Un retour partagé | 20 | Un trajet à vide en moins |
| Client | Une réservation deux jours à l'avance | 10 | Un agenda rempli tôt |
| Client | Un trajet entre 10 h et 16 h | 10 | Une heure creuse occupée |
| Chauffeur | Cinq cents kilomètres sans échappement | 60 | Une flotte plus propre |
| Chauffeur | Cinq retours vendus | 50 | Moins de kilomètres à vide |
| Chauffeur | Conduite à 85, bas de la fourchette | 60 | Moins de risques, moins d'énergie |
| Chauffeur | Cinq services de plus de 2 h 30 avec une vraie pause toutes les deux heures | 40 | Moins de fatigue au volant |

Une mission ne paie qu'une fois par mois : son identifiant porte le mois.

## Monter en fidélité

| Niveau | Client : points gagnés sur douze mois | Chauffeur : mois d'activité sur douze | Effet |
|---|---:|---:|---|
| Orange | 0 | 0 | |
| Magenta | 300 | 3 | Client : réservation 60 jours à l'avance. Chauffeur : avantages 10 % moins chers en points |
| Cyan | 1 200 | 9 | Avantages 25 % moins chers en points |

Un mois compte pour un chauffeur à partir de huit courses. Au-delà, le volume ne change rien : un niveau qui demande toujours plus de courses pousse à conduire fatigué.

## Dépenser

| Avantage | Points | Valeur maximale | Payé par | Condition |
|---|---:|---:|---|---|
| Attente offerte | 500 | 5 € | Cagnotte | |
| 3 € sur un trajet électrique | 300 | 3 € | Cagnotte | |
| Annulation tardive couverte | 1 500 | 15 € | Cagnotte | |
| 4 € de prélèvement rendus | 500 | 4 € | Cagnotte | Une fois par semaine |
| Recharge négociée | 300 | | Partenaire | Green Gold, contrat signé |
| Lavage intérieur | 250 | | Partenaire | Contrat signé |
| Remise sur l'entretien | 600 | | Partenaire | Conduite Expert, contrat signé |

Le chauffeur touche toujours son prix entier : la cagnotte paie la différence. Un avantage payé par la cagnotte demande au moins un point par centime de sa valeur maximale.

## Qui paie

1. Chaque course verse 15 % du revenu net de la plateforme dans la cagnotte.
2. Un échange est accepté si la cagnotte couvre sa valeur maximale, en plus de tout ce qui est déjà promis.
3. Sinon l'avantage attend, et l'écran le dit.
4. Un avantage non utilisé rend sa réserve à son expiration.

```text
échange possible  ⇔  cagnotte − promis ≥ valeur maximale de l'avantage
```

La plateforme ne peut donc pas distribuer plus qu'elle n'a gagné. En revanche un avantage peut attendre, si beaucoup de personnes échangent en même temps : c'est le risque accepté, et il est visible.

### Équilibre sur un mois

`programme()` calcule un mois d'un chauffeur et de ses clients avec les règles du produit, plafond de commission compris. Au-delà du plafond, la cagnotte reçoit moins alors que les points continuent : juger une course isolée ferait paraître le programme plus rentable qu'il ne l'est.

| Mesure | Valeur | Origine |
|---|---:|---|
| Coût d'un point client | 1,1 centime | 1 centime au catalogue, réduction Cyan comprise |
| Coût d'un point chauffeur | 0,96 centime | 0,8 centime au catalogue, réductions comprises |
| Couverture à l'usage attendu | de 155 % à 101 % | De 20 à 300 courses par mois |
| Couverture si presque tout est échangé | de 98 % à 71 % | Mêmes volumes : des avantages attendent |

Hypothèses, à remplacer par les valeurs constatées : 35 % de courses avec les clients du chauffeur, 10 % avec ceux d'un confrère, 55 % apportées par la plateforme ; 65 % des points échangés et 70 % du plafond consommé. Un essai refuse toute modification du barème, du catalogue ou de la part versée qui ferait passer l'usage attendu sous 100 %.

Le pilotage affiche les points en circulation, leur coût à l'usage attendu et la cagnotte disponible. Quand la cagnotte ne couvre plus l'usage attendu, trois réglages existent : la part versée, le prix des avantages, le délai entre deux échanges.

## Garde-fous

| Abus | Réponse |
|---|---|
| Course fictive entre complices | Une course terminée a une trace, un prix payé et un prélèvement supérieur à la valeur de ses points |
| Longue course pour des points | Plafond de 60 points |
| Compte multiple | Téléphone vérifié, moyen de paiement unique, à relier avant l'ouverture |
| Points achetés | Aucune opération ne crée un point sans course, mission ou défi |
| Conduite dangereuse pour gagner du temps | Aucun point ne récompense la rapidité. L'heure annoncée est celle de l'itinéraire, avec deux minutes de marge |
| Enchaîner les courses pour les points | Fidélité à l'ancienneté, prélèvement rendu une fois par semaine, mission sur les vraies pauses |

## Ce que les points ne font jamais

- Ils ne changent ni l'ordre des propositions, ni l'accès aux courses.
- Ils ne remplacent aucune part du revenu d'un chauffeur.
- Ils n'ouvrent pas un niveau Green ni une classe de conduite.

## Données et opérations

| Table | Contenu |
|---|---|
| `point` | Une ligne par course, mission ou échange : montant, détail des raisons, date, expiration |
| `shift` | Service terminé, avec la plus longue conduite sans vraie pause |
| `voucher` | Avantage remis, plafond, code, coût réel |
| `fund` | Entrées et sorties de la cagnotte |
| `benefit` | Offre partenaire signée |

`points.wallet`, `points.redeem`, `life.benefits`. La cagnotte entière est lisible par toute personne qui a un compte. Détail : [API.md](API.md).

Le solde est toujours recalculé à partir des lignes. Aucun total n'est stocké, aucun ne peut donc diverger.

## Limites

- Les parts d'échange et d'usage sont des hypothèses. Elles se corrigent avec les premiers mois d'activité.
- La cagnotte ne contient de l'argent réel que le jour où la plateforme encaisse un prélèvement. Aujourd'hui, elle est calculée et affichée.
- Aucun partenaire n'a signé : trois avantages restent fermés.
- La nature juridique des points est à confirmer avec un avocat avant l'ouverture, pour le client comme pour le chauffeur.

## Fiche

| Point | Réponse |
|---|---|
| Données | Kilomètres, émissions, classe de conduite, horaire de la course, missions, mois d'activité |
| Provenance | La course terminée, le bilan Green, le Driver Score, le carnet de bord |
| Calcul | Points par raison, plafonnés à 60 ; équilibre sur un mois |
| Règles | Un avantage n'est remis que s'il est couvert ; aucun point ne s'achète ni n'ouvre l'accès aux courses |
| API | `points.wallet`, `points.redeem`, `ops.overview` |
| Traitement | Une ligne par course, missions réglées à la suite, défi relu par le travail périodique |
| Interfaces | Onglet Rewards des deux côtés, fin de trajet, pilotage |
| Essais | `pillars.test.ts`, `domain.test.ts`, `town.test.ts`, `test_pillars.py` |
| Limites | Section ci-dessus |
| Statut | [ETAT_DES_FONCTIONS.md](ETAT_DES_FONCTIONS.md#rewards) |

## L'essayer

Terminer un trajet simulé, puis ouvrir l'onglet Rewards : les lignes de points de la course y sont. « Qui paie, et comment on gagne » montre la cagnotte.

Essais : `test/core/pillars.test.ts`, `test/core/pillars.ts`, `test/core/town.test.ts`.
