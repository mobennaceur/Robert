# ADR 0001 : démarrer par la réservation à l'avance

- Statut : remplacé par l'[ADR 0010](0010-depart-immediat-sur-la-carte.md) pour l'usage principal ; toujours appliqué dans « Mon activité »
- Date : 23 décembre 2026

## Contexte

Une application de course immédiate doit proposer une voiture en quelques minutes, donc couvrir chaque quartier. Un réseau de cent chauffeurs n'y suffit pas. Le chauffeur, lui, a des clients qui l'appellent la veille pour un train ou un avion. En 2025, l'heure de course a rapporté 70 à 85 € chez les plateformes professionnelles qui travaillent sur réservation, contre 48 € chez Uber (observatoire de l'ARPE). La part due à la réservation elle-même n'est pas mesurée.

## Décision

Un départ se réserve au moins deux heures à l'avance.

## Options écartées

La course immédiate dès le lancement : elle oppose ROBERT aux applications installées sur leur terrain. Un service mixte : tant que le réseau est petit, une course immédiate acceptée au mauvais moment fait manquer une réservation.

## Conséquences

L'agenda du chauffeur devient l'écran central. L'attribution reste simple et explicable. Le suivi en direct se limite à l'approche et à la course.

## Condition de révision

Au-delà de mille chauffeurs, ouvrir la course immédiate là où la densité permet une prise en charge en moins de huit minutes.
