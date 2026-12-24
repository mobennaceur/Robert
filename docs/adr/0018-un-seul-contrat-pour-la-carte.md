# ADR 0018 : la carte et l'API partagent un seul contrat

- Statut : accepté
- Date : 24 décembre 2026

## Contexte

Les tableaux de bord des piliers ont besoin des mêmes données dans la simulation, dans un salon et sur un serveur. Trois sources auraient donné trois calculs.

## Décision

La plateforme entière tourne partout. Dans la simulation et le salon, ses données tiennent en mémoire ; sur le serveur, dans PostgreSQL. Le lien de la carte porte les opérations du contrat, avec les droits de la personne.

Seules les opérations des piliers passent par ce lien. Les mots de passe, la réservation et le pilotage gardent l'API et ses limites propres. Le serveur vérifie la session à chaque appel.

## Options écartées

- **Des écrans de démonstration avec des nombres écrits d'avance.** Rien n'aurait prouvé que le calcul fonctionne.
- **Tout ouvrir par le lien de la carte.** Un essai de mots de passe aurait échappé aux limites de l'API.

## Conséquences

Un bilan montré à l'écran est celui de la base, au gramme près : un essai du serveur le vérifie. Une pièce jointe, trop lourde pour ce lien, passe par l'API.

## Condition de révision

Un second serveur : les positions en mémoire devront alors être partagées.
