# Design system

## L'idée

Un ruban relie le départ à l'arrivée. Sur l'image de référence fournie, un ruban de largeur constante dessine des lettres, avec des virages arrondis et une couleur qui circule. Dans ROBERT, ce ruban est l'itinéraire : il s'allume quand la réservation se remplit, avance avec la course, mesure un plafond, trace le trajet sur la carte. On reconnaît l'application sans lire son nom.

Deux couleurs, deux personnes. Le client est en couleurs chaudes, de l'orange au magenta. Le chauffeur est en couleurs froides, du cyan à l'indigo. Quand une course est confirmée, les deux rubans se rejoignent. La même règle vaut pour les boutons : orange dans l'espace client, cyan dans l'espace chauffeur.

Aucune bibliothèque de composants n'est utilisée.

Deux générations cohabitent. La carte, page d'accueil depuis la version 0.3.0, suit la grammaire décrite dans [UX_STRATEGY.md](UX_STRATEGY.md) et ses éléments sont listés [plus bas](#éléments-de-la-carte). « Mon activité » garde les composants de la version 0.2, dessinés dans `web/design/`. L'[ADR 0011](adr/0011-carte-comme-entree-unique.md) explique ce choix.

## Jetons

Les valeurs sont écrites une fois, dans `design/tokens.json`. La commande `node tools/tokens.mjs` en tire `web/design/tokens.css`, et un contrôle refuse une différence entre les deux. Une version Swift ou Android partirait du même fichier.

**Mesures.** Tout découle d'un module de 9 pixels, l'épaisseur du ruban. L'intervalle entre deux rubans a la même mesure, le rayon d'un virage vaut 44 pixels. Les arrondis suivent la taille de l'objet : 14 pour un champ, 16 pour un bouton, 22 pour un bloc, 30 pour une feuille.

**Espacements.** 4, 8, 12, 16, 22, 32 et 44 pixels. La marge latérale est de 22.

**Textes.** Red Hat Display pour les titres et les prix, Figtree pour le reste. Les deux polices sont libres et livrées avec l'application. Les tailles sont exprimées en `rem`. Un iPhone n'applique pas son réglage de taille aux pages : `web/early.js` le lit à travers la police système et l'applique.

| Style | Taille | Emploi |
|---|---:|---|
| Prix | 46 px | Un seul par écran |
| Titre 1, 2, 3 | 31, 26, 21 px | Écran, partie, feuille |
| Fort | 18 px | Valeur saisie, nom, bouton |
| Corps | 16 px | Texte courant |
| Petit | 14 px | Précision, aide |
| Repère | 11 px, capitales espacées | Nom d'un champ ou d'une partie, jamais une phrase |

**Couleurs.** Chaque couleur a une valeur de nuit et une valeur de jour. Les chiffres sont les contrastes mesurés sur le fond ; la norme demande 4,5 pour un texte.

| Rôle | Nuit | Contraste | Jour | Contraste |
|---|---|---:|---|---:|
| Fond | #0D1022 | | #F4F4FA | |
| Surface | #161A35 | | #FFFFFF | |
| Texte | #FFFFFF | 18,8 | #0D1022 | 17,2 |
| Texte secondaire | #B9BCD0 | 10,0 | #444867 | 8,1 |
| Texte discret | #979CC0 | 6,9 | #5F6385 | 5,4 |
| Client | #FE9C24 | 9,0 | #A65200 | 5,0 |
| Chauffeur | #2DB4F6 | 8,0 | #00699F | 5,5 |
| Alerte | #FF8A80 | 8,4 | #B3261E | 6,0 |

Le violet et l'indigo ne servent qu'aux rubans : leur contraste est trop faible pour du texte. Une couleur n'est jamais seule à porter une information, un mot l'accompagne toujours.

**Mouvement.** 140 ms pour un appui, 260 ms pour une feuille, 620 ms pour le tracé d'un ruban. Tout s'arrête si le téléphone demande de réduire les animations.

## Composants

| Composant | Fichier | États prévus |
|---|---|---|
| Ruban de réservation (`RibbonForm`) | `ribbon.tsx` | Étape vide, remplie, en erreur ; largeur libre |
| État de la course (`StatusRibbon`) | `ribbon.tsx` | Cinq étapes, avec le texte de l'étape en cours |
| Trajet (`RouteLine`) | `ribbon.tsx` | Client, chauffeur, éteint |
| Jauge (`Gauge`) | `ribbon.tsx` | Client, chauffeur |
| Carte (`RideMap`) | `map.tsx` | Chargement, fond affiché, tracé seul quand le réseau manque |
| Bouton (`Button`) | `ui.tsx` | Principal, calme, retrait ; appuyé, en cours, désactivé |
| Champ (`Field`) | `ui.tsx` | Vide, actif, aide, erreur annoncée par le lecteur d'écran |
| Interrupteur, choix, compteur | `ui.tsx` | Actif, inactif, désactivé, bornes atteintes |
| Ligne (`Row`) | `ui.tsx` | Information, lien, action |
| Feuille (`Sheet`) | `ui.tsx` | Hauteur du contenu ou pleine hauteur ; se place au-dessus du clavier |
| Message bref (`toast`) | `ui.tsx` | Information, erreur, lien |
| Icône (`Icon`) | `icons.tsx` | 49 dessins sur une grille de 24, trait de 2, bouts francs et virages arrondis comme le ruban |

Un bouton qui lance une opération montre qu'elle est en cours et refuse un second appui. Une liste vide dit ce qu'on peut faire, une erreur dit ce qui s'est passé et comment en sortir.

## Éléments de la carte

| Élément | Fichier | Rôle |
|---|---|---|
| Panneau (`Dock`) | `web/live/ui/dock.tsx` | Un seul à la fois. Son bord est un ruban qui s'allume avec l'avancement. Il défile si le texte est très agrandi |
| Action (`Act`) | `web/live/ui/dock.tsx` | Départ franc, arrivée ronde. Occupée après un appui, retenue quand elle vient d'apparaître |
| Chiffres-rubans (`Figures`) | `web/live/ui/figures.tsx` | Le nombre principal de l'écran, et lui seul |
| Choix, réglage, interrupteur, champ | `web/live/ui/parts.tsx` | La valeur retenue prend la forme d'un ruban |
| Calque (`Overlay`) | `web/live/map/overlay.ts` | Rubans, voitures, visages, secteurs, points. Dessiné au-dessus du fond, à trente images par seconde |
| Fond (`City`, `FlatMap`) | `web/live/map/` | MapLibre en relief, ou plan sans accélération graphique |
| Signal (`Meeting`) | `web/live/app/signal.tsx` | Trois rubans, six combinaisons, identiques sur les deux téléphones |
| Sons (`chime`) | `web/live/ui/chime.ts` | Trois notes montantes pour une demande, deux descendantes pour une nouvelle |

## Écrire dans l'interface

- Le bouton dit ce qui va arriver : « Demander à Karim », « Terminer la course ».
- Les chiffres remplacent les adjectifs. Le chauffeur lit « 53,76 € nets pour vous » avant de répondre.
- Une date qui sert de preuve est complète. Ailleurs, « demain, 08:00 » suffit.
- Ce qui est fictif est toujours signalé par le mot « Essai ».
- Vouvoiement, phrases courtes, aucun point d'exclamation.

## Accessibilité

Tous les écrans sont contrôlés dans les deux thèmes avec axe-core, sur les règles WCAG 2.2 de niveau A et AA, à chaque modification. Le résultat courant figure dans [TESTS.md](TESTS.md).

- Zones à toucher de 44 pixels au moins.
- Feuilles et questions construites sur l'élément `dialog` : clavier, retour et lecteur d'écran sont gérés par le système.
- La carte n'est jamais le seul moyen de comprendre un trajet : adresses, heures et étape sont écrites à côté.
- Le réglage de taille du téléphone est suivi, jusqu'au double. Aucun écran ne déborde alors, et aucun bouton n'est coupé.

L'essai avec VoiceOver par une personne qui l'utilise tous les jours reste à faire. Un outil automatique ne détecte qu'une partie des difficultés.

## Changer l'identité

Le nom est écrit une seule fois, dans `core/name.ts` : écrans, notifications et application iPhone le reprennent, et un essai vérifie qu'il ne figure nulle part ailleurs. Trois dessins seraient à refaire avec un autre nom : le monogramme et le mot-symbole, dans `web/design/brand.tsx`, et l'icône, dans `static/icons/`.

L'image de référence portait les mentions « THE BRAND » et « TAGLINE HERE » autour d'un monogramme TC : c'est un modèle de logo. Elle a inspiré le ruban et sa palette. Le monogramme de ROBERT est un dessin original.
