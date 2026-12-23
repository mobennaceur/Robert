# ADR 0002 : commission selon l'origine du client, plafonnée

- Statut : accepté comme hypothèse, à confirmer par le test terrain
- Date : 23 décembre 2026

## Contexte

La commission réduite, le plafond, l'abonnement et le relais entre confrères existent déjà en France, séparément. ROBERT démarre sans marque ni demande. Il doit obtenir des chauffeurs qu'ils amènent leurs clients.

## Décision

Prélever 4 % sur une course avec un client du chauffeur, 15 % sur celle d'un confrère, dont 3 % reversés pendant 24 mois à celui qui a amené le client, et 20 % quand ROBERT a trouvé le client. La commission s'arrête à 249 € par mois et par chauffeur, hors frais techniques de 4 %.

L'origine est fixée à la première réservation. Ni un code lu à bord, ni un relais ne la modifient.

## Options écartées

Une commission unique : elle fait payer au chauffeur l'accès à ses propres clients. Un abonnement : simple et prévisible, sans intérêt pour un chauffeur qui débute avec peu de courses. Les deux formules sont présentées aux chauffeurs du test, dans l'application, pour qu'ils puissent dire qu'ils les préfèrent.

## Conséquences

L'origine de chaque client est enregistrée, datée et visible du chauffeur. Le décompte distingue frais techniques, commission et droit d'apport. Tous les taux sont réunis dans `core/domain/params.ts`.

## Condition de révision

Moins de trois chauffeurs sur dix amènent huit clients pendant le test, ou la majorité préfère une autre formule.
