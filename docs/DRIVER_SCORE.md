# ROBERT DRIVER SCORE

Une note de conduite sur 100, calculée sur ce que le téléphone a mesuré, avec sa fourchette. Le chauffeur voit chaque événement, peut le contester, et sait ce qui lui rapporterait le plus de points.

Calcul, pondération et sources : [DRIVER_SCORING_METHODOLOGY.md](DRIVER_SCORING_METHODOLOGY.md). État de chaque fonction : [ETAT_DES_FONCTIONS.md](ETAT_DES_FONCTIONS.md).

## Ce que voit le chauffeur

| Élément | Contenu |
|---|---|
| Note | Valeur et fourchette à 90 %, « provisoire » sous 100 km |
| Détail | Cinq parties, chacune avec ses points, son taux mesuré et son unité |
| Classe | Safe, Advanced, Expert, Elite, et ce qui manque pour la suivante |
| Évolution | Huit semaines, plus la note de chaque trajet |
| Points forts et conseil | Un seul conseil : l'effort qui rapporte le plus, avec le gain exact |
| Événements | Lieu, heure, valeur mesurée, limitation retenue, statut |
| Contestation | Six motifs. L'événement cesse aussitôt de compter |

## Ce que voit le client

La classe prouvée, jamais les événements. Une conduite encore provisoire est dite provisoire. Le client peut classer les propositions par conduite ; ce tri est son choix, jamais celui de la plateforme.

## Classes

| Classe | Bas de la fourchette | Distance sur 60 jours |
|---|---:|---:|
| Safe | 60 | 100 km |
| Advanced | 75 | 250 km |
| Expert | 85 | 600 km |
| Elite | 92 | 1 500 km |

Le seuil s'applique au bas de la fourchette. Une bonne note sur peu de kilomètres ne donne donc pas une classe haute.

## Ce que le score change, et ce qu'il ne change pas

| Il change | Il ne change pas |
|---|---|
| Les points de conduite : 0,2 à 0,6 point par kilomètre | L'accès aux courses |
| La mission mensuelle « 85 à la fin du mois » | L'ordre des propositions, sauf si le client trie par conduite |
| L'avantage d'entretien, quand un garage aura signé | La commission |
| | Le compte : aucune suspension n'est décidée par une note |

Aucune opération du code ne lit le score pour refuser une course ou fermer un compte. Un essai le vérifie : avec une note de 98, de 12 ou sans note, un chauffeur garde la même place dans les propositions, reçoit la même demande, au même prix (`test/core/live.test.ts`).

La note n'est pas une preuve. Elle ne dit pas qui a commis une infraction, et rien n'est transmis à un assureur ou à une autorité.

## Mesurer sur son propre téléphone

En service, le téléphone enregistre la position et, si le chauffeur l'accepte, le capteur de mouvement. La trace est analysée sur place à la fin de chaque trajet, puis effacée ; seule la synthèse part au service. L'écran Score montre que la mesure est en cours et la vitesse lue. Code : [`core/drive/recorder.ts`](../core/drive/recorder.ts), `web/live/state/recorder.ts`.

## Combinaison avec Green

Une course ajoute les points de distance, d'émissions et de conduite, ligne par ligne. Un chauffeur à la conduite souple dans une voiture sans échappement gagne jusqu'à 2,6 points par kilomètre, contre 1 pour la distance seule. Détail : [REWARDS_ENGINE.md](REWARDS_ENGINE.md).

## Données

| Donnée | Lieu | Durée |
|---|---|---|
| Position, vitesse, mouvement chaque seconde | Téléphone du chauffeur | Effacées après l'analyse du trajet |
| Résumé du trajet : distance, durées, relances, appuis | `trip` | 180 jours |
| Événement : nature, heure, position arrondie à une dizaine de mètres, valeur, statut | `motion` | 180 jours |

## Opérations

`drive.record`, `drive.score`, `drive.contest`, `ops.contests`, `ops.contest`. Détail : [API.md](API.md).

## Fiche

| Point | Réponse |
|---|---|
| Données | Position, vitesse, cap et mouvement chaque seconde, limitation de la rue |
| Provenance | GPS et capteur de mouvement du téléphone, serveur de limitations s'il est branché |
| Calcul | Taux d'événements au kilomètre, cinq parties pondérées, fourchette à 90 % |
| Règles | Provisoire sous 100 km ; un freinage isolé ne compte pas ; une limitation supposée ne juge personne |
| API | `drive.*`, `ops.contests`, `ops.contest` |
| Traitement | Analyse dans le téléphone, synthèse en base, classe recalculée, effacement après 180 jours |
| Interfaces | Onglet Score du chauffeur, classe sur les propositions, contestations au pilotage |
| Essais | `drive.test.ts`, `pillars.test.ts`, `live.test.ts`, `test_pillars.py`, `test_together.py` |
| Limites | Section « Limites » ci-dessous |
| Statut | [ETAT_DES_FONCTIONS.md](ETAT_DES_FONCTIONS.md#driver-score) |

## Contestation

1. Le chauffeur choisit un motif : danger évité, geste du passager, téléphone, limitation fausse, GPS, autre.
2. L'événement ne compte plus, tout de suite.
3. Une personne répond avec une explication. Elle retire l'événement ou le maintient.
4. Le chauffeur lit la réponse sur l'événement.

## Limites

- La vitesse ne compte que sur le trajet prévu, là où la limitation est documentée. Sans serveur de limitations (`ROBERT_LIMITS_URL`), elle est retirée du calcul et la note se fait sur les quatre autres parties : voir la méthode.
- Un téléphone sur un support mou, dans une poche ou tenu à la main mesure mal les mouvements. Le capteur confirme un événement ; il n'en crée aucun.
- Une application web ne mesure rien écran éteint.
- Les seuils viennent d'études faites avec d'autres appareils. Ils demandent un essai sur route avant toute récompense de valeur.

## L'essayer

Suivre une course simulée jusqu'à l'arrivée, côté chauffeur, puis ouvrir l'onglet Score. La voiture roule seconde par seconde sur le tracé ; la note est calculée sur cette trace, elle n'est écrite nulle part à l'avance.
