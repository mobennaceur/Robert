# ADR 0014 : un essai entre vrais téléphones, sans serveur

- Statut : accepté pour les essais
- Date : 24 décembre 2026

## Contexte

Le site est publié sur GitHub Pages, qui ne fait tourner aucun programme. Attendre l'installation d'un serveur pour voir deux téléphones sur la même carte repousserait la première démonstration réelle.

## Décision

Le téléphone de l'organisateur fait tourner le monde. Les autres le joignent par un relais public de messages MQTT. Les messages sont chiffrés de bout en bout : la clé de l'organisateur est dans l'invitation, et le relais ne peut pas lire ce qu'il transporte.

Quatre relais publics sont tentés dans l'ordre. Un relais personnel peut les remplacer.

## Options écartées

- **Une connexion directe entre téléphones (WebRTC).** Elle demande quand même un service de mise en relation, et échoue souvent entre deux réseaux mobiles.
- **Un serveur de démonstration chez un hébergeur gratuit.** Un compte et une dépendance de plus, au nom du porteur du projet.

## Conséquences

Un relais public n'offre aucune garantie. Il voit l'adresse réseau des téléphones et l'heure des messages. Le salon convient à un essai entre proches, et l'écran le dit. Les relais sont vérifiés chaque semaine.

## Condition de révision

La mise en service du serveur : le salon pourra alors passer par lui.
