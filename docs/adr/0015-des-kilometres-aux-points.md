# ADR 0015 : les kilomètres de fidélité deviennent des points

- Statut : accepté
- Date : 24 décembre 2026

## Contexte

La version 0.2 récompensait la distance, pour le client seulement. Le brief demande de récompenser aussi l'écologie, la conduite et la participation au réseau, pour le client et pour le chauffeur.

## Décision

Un seul livre de points, avec une ligne par course et le détail de ses raisons. Un kilomètre de fidélité déjà acquis vaut un point : la migration 0002 convertit les soldes, sur le serveur comme dans les téléphones. Un point n'est jamais une monnaie.

Un avantage n'est remis que si la cagnotte couvre son plafond, en plus de tout ce qui est déjà promis. La part versée, 15 % du revenu net, est réglée sur un mois entier, avec les clients personnels du chauffeur et le plafond de commission.

La fidélité d'un client suit ses points de l'année. Celle d'un chauffeur suit ses mois d'activité, jamais le nombre de courses.

## Options écartées

- **Un niveau chauffeur au nombre de courses**, comme le font les plateformes. Il pousse à conduire plus longtemps, contre l'intérêt du chauffeur et du passager.
- **Régler le programme sur une course apportée par la plateforme.** Le calcul paraît rentable, mais plus d'une course sur trois se fait avec un client personnel et ne verse presque rien.

- **Deux monnaies, une pour l'écologie et une pour la distance.** Deux soldes à comprendre, deux catalogues, et un doute permanent sur leur valeur.
- **Un cours variable du point, selon la cagnotte.** Une promesse qui change de valeur n'est plus une promesse.
- **Points payés sur le budget de communication.** Le programme s'arrêterait avec le budget.

## Conséquences

Un avantage peut attendre quand la cagnotte est basse. L'écran le dit, et la cagnotte est lisible par tous.

## Condition de révision

Plus d'un échange refusé sur dix faute de cagnotte, ou moins d'un point sur cinq dépensé au bout de six mois.
