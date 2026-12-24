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
| Mission du mois | 10 à 60 | oui | oui |
| Défi collectif atteint | 25 | oui | |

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

Une mission ne paie qu'une fois par mois : son identifiant porte le mois.

## Dépenser

| Avantage | Points | Valeur maximale | Payé par | Condition |
|---|---:|---:|---|---|
| Attente offerte | 350 | 5 € | Cagnotte | |
| 3 € sur un trajet électrique | 400 | 3 € | Cagnotte | |
| Annulation tardive couverte | 1 000 | 15 € | Cagnotte | |
| 4 € de prélèvement rendus | 500 | 4 € | Cagnotte | |
| Recharge négociée | 300 | | Partenaire | Green Gold, contrat signé |
| Lavage intérieur | 250 | | Partenaire | Contrat signé |
| Remise sur l'entretien | 600 | | Partenaire | Conduite Expert, contrat signé |

Le chauffeur touche toujours son prix entier : la cagnotte paie la différence.

Le dernier niveau de fidélité réduit d'un quart le nombre de points demandé.

## Qui paie

1. Chaque course verse 10 % du revenu net de la plateforme dans la cagnotte.
2. Un échange est accepté si la cagnotte couvre sa valeur maximale, en plus de tout ce qui est déjà promis.
3. Sinon l'avantage attend, et l'écran le dit.
4. Un avantage non utilisé rend sa réserve à son expiration.

```text
échange possible  ⇔  cagnotte − promis ≥ valeur maximale de l'avantage
```

La plateforme ne peut donc pas distribuer plus qu'elle n'a gagné. En revanche un avantage peut attendre, si beaucoup de personnes échangent en même temps : c'est le risque accepté, et il est visible.

| Mesure | Valeur | Origine |
|---|---:|---|
| Coût maximal d'un point client | 1,5 centime | Annulation couverte, 15 € pour 1 000 points |
| Coût maximal d'un point chauffeur | 0,8 centime | 4 € pour 500 points |
| Course électrique de 10 km à 25 € | 42 centimes versés | 20 points client et 24 points chauffeur, 49 centimes au plus, 22 attendus |

La dernière ligne montre la limite du réglage : au pire, les points d'une course électrique coûtent un peu plus que ce qu'elle verse. La règle d'échange protège la caisse, et l'usage attendu reste sous le versement. Le taux d'usage retenu, 65 % des points et 70 % du plafond, est une hypothèse. Le pilotage doit le suivre dès les premiers échanges.

## Garde-fous

| Abus | Réponse |
|---|---|
| Course fictive entre complices | Une course terminée a une trace, un prix payé et un prélèvement supérieur à la valeur de ses points |
| Longue course pour des points | Plafond de 60 points |
| Compte multiple | Téléphone vérifié, moyen de paiement unique, à relier avant l'ouverture |
| Points achetés | Aucune opération ne crée un point sans course, mission ou défi |
| Conduite dangereuse pour gagner du temps | Aucun point ne récompense la rapidité |

## Ce que les points ne font jamais

- Ils ne changent ni l'ordre des propositions, ni l'accès aux courses.
- Ils ne remplacent aucune part du revenu d'un chauffeur.
- Ils n'ouvrent pas un niveau Green ni une classe de conduite.

## Données et opérations

| Table | Contenu |
|---|---|
| `point` | Une ligne par raison : montant, course, date, expiration |
| `voucher` | Avantage remis, plafond, code, coût réel |
| `fund` | Entrées et sorties de la cagnotte |
| `benefit` | Offre partenaire signée |

`points.wallet`, `points.redeem`, `life.benefits`. La cagnotte entière est lisible par toute personne qui a un compte. Détail : [API.md](API.md).

Le solde est toujours recalculé à partir des lignes. Aucun total n'est stocké, aucun ne peut donc diverger.

## L'essayer

Terminer un trajet simulé, puis ouvrir l'onglet Rewards : les lignes de points de la course y sont. « Qui paie, et comment on gagne » montre la cagnotte.

Essais : `test/core/pillars.test.ts`, `test/core/pillars.ts`, `test/core/town.test.ts`.
