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

## Fidélité

Chaque kilomètre parcouru s'ajoute à un compteur, 20 % de plus en véhicule électrique. Un kilomètre vaut 12 mois et n'a pas de valeur en argent. Il ouvre deux niveaux de service et s'échange contre deux bons :

| Bon | Prix | Ce qu'il couvre |
|---|---:|---|
| Attente offerte | 200 km | Jusqu'à 5 € d'attente au départ |
| Annulation tardive couverte | 600 km | Jusqu'à 15 € de frais d'annulation |

À 100 km sur l'année, le client peut réserver 60 jours à l'avance au lieu de 30. À 300 km, les bons coûtent 25 % de moins.

**La dépense est bornée.** Chaque course verse 10 % du revenu net de ROBERT à une cagnotte commune. Un bon n'est délivré que si la cagnotte couvre son coût maximal, en plus de tous les bons déjà promis. Le chauffeur est remboursé par la cagnotte et ne finance rien.

Trois missions par mois existent, chacune pour un besoin du réseau : deux trajets en électrique (quota légal de véhicules à faibles émissions), une réservation 48 heures à l'avance (organisation du chauffeur), un départ entre 10 h et 16 h (heures creuses).

## Commerces partenaires

Un commerce proche de l'arrivée peut offrir un avantage au passager. Il le déduit de sa propre note, puis paie 2 € par visite constatée, dont la moitié revient au chauffeur. Le client doit avoir donné son accord, et le commerce ne reçoit aucune identité.

## Récompenses des chauffeurs

Le brief demandait des récompenses kilométriques pour les chauffeurs. Elles sont remplacées par le plafond de commission et par le droit d'apport. Payer un chauffeur au kilomètre revient à lui rendre une partie du prélèvement, avec une incitation à rouler davantage et un risque de requalification en salariat. Le compteur du mois et le montant restant avant le plafond sont affichés dans son écran Revenus.

## Pendant l'essai

Aucun de ces montants n'est encaissé. L'application les calcule et les affiche pour que le chauffeur puisse juger, et l'espace Pilotage lui demande quelle formule il accepterait : commission selon l'origine, commission unique ou abonnement.
