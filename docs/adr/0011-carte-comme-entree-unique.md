# ADR 0011 : la carte est la seule entrée, « Mon activité » garde le reste

- Statut : accepté. Depuis la version 0.4, les points, les missions et les avantages reviennent sur la carte ([ADR 0015](0015-des-kilometres-aux-points.md))
- Date : 24 décembre 2026

## Contexte

La version 0.2 comptait 33 adresses d'écran et deux barres d'onglets. L'audit relève une navigation confuse et des fonctions rarement utiles présentées au même niveau que le trajet. Supprimer du code qui fonctionne aurait pourtant fait perdre l'agenda, les factures et la clientèle.

## Décision

La page d'accueil est une carte, avec un seul panneau dont le contenu suit la situation. Tout ce qui ne sert pas à bouger maintenant vit sur une page à part, « Mon activité », atteinte depuis le visage en haut à droite.

| Fonction de la version 0.2 | Devenir |
|---|---|
| Réservation à l'avance, agenda, clientèle, tarif, factures, dossier, pilotage | Inchangés, dans « Mon activité » |
| Page publique et code d'un chauffeur, liens de suivi | Inchangés. Les anciennes adresses y mènent toujours |
| Kilomètres, niveaux, missions, bons | Conservés dans « Mon activité », retirés de la carte |
| Avantages de commerces par code | Conservés. Sur la carte, un commerce paie directement une partie du trajet |
| Essai avec données fictives | Conservé dans « Mon activité ». La carte a sa propre ville de simulation |

Rien n'a été supprimé.

## Options écartées

Un onglet « Carte » ajouté aux autres : le défaut de navigation serait resté. Une réécriture complète de « Mon activité » : le gain est faible tant que des chauffeurs ne l'ont pas utilisée.

## Conséquences

Deux styles cohabitent pour un temps. La page de la carte ne charge pas le code de l'autre, donc elle s'ouvre plus vite.

## Condition de révision

Le test terrain. Une fonction de « Mon activité » que personne n'ouvre en huit semaines sera retirée, avec une fiche.
