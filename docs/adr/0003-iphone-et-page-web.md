# ADR 0003 : application iPhone et page de réservation web

- Statut : accepté, précisé par l'[ADR 0004](0004-application-web-et-coque-iphone.md)
- Date : 23 décembre 2026

## Contexte

La première version vise l'iPhone. Les clients arrivent en scannant un code affiché dans la voiture, avec n'importe quel téléphone.

## Décision

Livrer l'application pour iPhone, et permettre à tout passager de réserver et de suivre sa course depuis une page web, sans compte ni installation.

## Options écartées

L'iPhone seul : une partie des passagers ne pourrait pas réserver. Une application iPhone et une application Android séparées : le travail double avant d'avoir vérifié l'usage.

## Conséquences

La page web et l'application sont un seul et même code. Le téléphone Android d'un passager est donc servi dès la première version.

## Condition de révision

Aucune : la question du second système est traitée par l'ADR 0004.
