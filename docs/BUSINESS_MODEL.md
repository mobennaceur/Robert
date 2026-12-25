# Modèle économique

Ce document décrit les règles que l'application applique. Elles sont des **hypothèses de travail** : le test terrain doit les confirmer ou les changer. Les projections financières font partie du dossier stratégique, conservé hors de ce dépôt public.

Les prélèvements ci-dessous s'appliquent aussi aux courses prises sur la carte. Un retour ouvert ajoute une règle : le chauffeur fixe sa remise, jusqu'à 50 %, et le prix ne descend pas sous les minimums du secteur.

Toutes les valeurs se trouvent dans un seul fichier, `core/domain/params.ts`.

## Prélèvement selon l'origine du client

| Qui a amené le client | Prélèvement sur le chauffeur, TTC | Détail |
|---|---:|---|
| Le chauffeur qui roule | 4 % | Frais techniques |
| Un confrère | 15 % | Frais techniques, commission de 11 % dont 3 % versés au confrère |
| ROBERT | 20 % | Frais techniques, commission de 16 % |

La commission s'arrête à 249 € par mois et par chauffeur. Au-delà, seuls les 4 % de frais techniques restent dus.

Pour une course à 43 €, le chauffeur garde 41,28 €, 36,55 € ou 34,40 € selon l'origine. Dans le deuxième cas, le confrère qui a amené le client reçoit 1,29 €.

**L'origine se fixe une fois.** Elle est enregistrée à la première course, avec sa date. Ni un code scanné ensuite, ni un relais ne la modifient. Le droit d'apport dure 24 mois.

**Les entreprises** apportées par ROBERT paient en plus 6 % HT de frais de gestion, contre un relevé mensuel unique et un règlement en fin de mois.

## Prix d'une course

Le chauffeur fixe sa grille : prise en charge, prix au kilomètre, prix à la minute, minimum, majoration de nuit, attente incluse. Le client voit un prix ferme, arrondi aux 50 centimes supérieurs, valable 20 minutes.

Trois planchers s'appliquent toujours, nets de prélèvement : 9 € par course, 30 € par heure de course et 1 € par kilomètre. Si la grille du chauffeur donne moins, le prix est relevé.

La durée vient du service d'itinéraires, qui ignore la circulation. Elle est multipliée par 1,35 aux heures de pointe et 1,15 aux heures chargées. Ces deux coefficients sont estimés ; le test terrain mesure les durées réelles pour les corriger.

## Fidélité et récompenses

Un seul programme de points pour le client et pour le chauffeur : distance, émissions, conduite, ponctualité, vigilance et missions. Barème, catalogue, coût et financement : [REWARDS_ENGINE.md](REWARDS_ENGINE.md).

**La dépense est bornée.** Chaque course verse 15 % du revenu net de ROBERT à une cagnotte commune. Un avantage n'est remis que si la cagnotte couvre son coût maximal, en plus de tout ce qui est déjà promis. Le chauffeur est remboursé par la cagnotte et ne finance rien.

**Le programme se finance à l'usage attendu.** Le calcul porte sur un mois entier, clients personnels et plafond de commission compris : c'est là que la cagnotte reçoit le moins. De 20 à 300 courses par mois, elle couvre entre 155 % et 101 % de l'usage attendu.

## Commerces partenaires

Un commerce proche de l'arrivée peut offrir un avantage au passager. Il le déduit de sa propre note, puis paie 2 € par visite constatée, dont la moitié revient au chauffeur. Le client doit avoir donné son accord, et le commerce ne reçoit aucune identité.

## Récompenses des chauffeurs

Une prime au kilomètre rendrait au chauffeur une partie de son prélèvement en échange de plus d'heures au volant. Le programme évite ce travers de trois façons : l'avantage en euros s'échange une fois par semaine, la fidélité se compte en mois d'activité, et les missions portent sur les kilomètres propres, les retours vendus, la conduite et les vraies pauses.

Le plafond de commission et le droit d'apport restent les deux avantages principaux. Aucun point ne change l'ordre des propositions ni l'accès aux courses. Un programme qui oriente le comportement d'un chauffeur peut être lu comme un indice de direction : ce point est à faire valider par un avocat avant l'ouverture.

## Pendant l'essai

Aucun de ces montants n'est encaissé. L'application les calcule et les affiche pour que le chauffeur puisse juger, et l'espace Pilotage lui demande quelle formule il accepterait : commission selon l'origine, commission unique ou abonnement.
