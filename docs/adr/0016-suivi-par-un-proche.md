# ADR 0016 : un lien de suivi pour les proches

- Statut : accepté
- Date : 24 décembre 2026

## Contexte

Un proche doit pouvoir suivre une course sans compte ni installation. Le site public n'a pas de serveur ; le service, lui, en aura un.

## Décision

Deux chemins derrière la même page.

- **Avec un serveur**, un jeton impossible à deviner. Le serveur lit la course en mémoire et rend une vue réduite. Le partage se coupe à tout moment.
- **Sans serveur**, le téléphone chiffre ce qu'il montre et le confie à un relais public. La clé est dans la partie du lien que le navigateur n'envoie pas.

Le lien vaut autorisation. Il s'éteint trente minutes après l'arrivée.

## Options écartées

- **Demander un compte au proche.** Il ouvre le lien une fois, parfois dans l'urgence.
- **Envoyer la position par SMS à intervalles réguliers.** Un coût par message, et une position toujours en retard.

## Conséquences

Qui reçoit le lien peut le transmettre. L'écran le dit, montre qui l'a ouvert, et permet de le couper.

## Condition de révision

L'application native, qui pourra envoyer la position écran éteint.
