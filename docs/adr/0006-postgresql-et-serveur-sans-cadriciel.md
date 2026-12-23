# ADR 0006 : PostgreSQL et un serveur Node.js sans cadriciel

- Statut : accepté
- Date : 23 décembre 2026

## Contexte

Le service manipule de l'argent, des factures numérotées et des courses que deux chauffeurs peuvent accepter en même temps. Une petite équipe doit pouvoir l'exploiter et le comprendre en entier.

## Décision

PostgreSQL pour toutes les données. Un seul serveur, en TypeScript, avec le module HTTP de Node.js. Les transactions déclarent leur niveau d'isolation. Le déploiement tient dans un fichier Docker Compose.

## Options écartées

Des microservices : aucune équipe séparée ne le justifie. Une base de documents : la numérotation des factures et l'attribution demandent des transactions. Un cadriciel comme NestJS ou Fastify : près de 80 routes tirées d'un même contrat tiennent en 230 lignes, sans suivre les versions d'un tiers. Un ORM : le modèle est décrit une fois et les requêtes sont peu variées.

## Conséquences

Le serveur n'utilise que deux bibliothèques : `pg` pour la base et `web-push` pour les notifications. Ce qu'un cadriciel aurait apporté est écrit et essayé dans le projet : limites de fréquence, en-têtes de sécurité, journal, arrêt propre.

Le serveur garde en mémoire les flux ouverts et les compteurs de fréquence. Il faudra les partager avant d'en lancer un second.

## Condition de révision

Un second serveur devient nécessaire, ou l'équipe dépasse dix personnes.
