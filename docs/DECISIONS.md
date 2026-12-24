# Registre des décisions

Les choix structurants ont chacun une fiche, un ADR, qui donne le contexte, les options écartées et le fait qui conduirait à revenir dessus. Le plan validé le 23 décembre 2026 a rendu définitives les décisions 1 à 3, proposées en phase 1.

| Sujet | Décision | Statut | Fiche |
|---|---|---|---|
| Premier marché | Réservation deux heures à l'avance au moins | Remplacée par la 0010, sauf dans « Mon activité » | [0001](adr/0001-reservation-a-l-avance.md) |
| Rémunération | 4, 15 ou 20 % selon l'origine du client, plafond de 249 € par mois | Hypothèse, à confirmer par le test | [0002](adr/0002-commission-selon-origine.md) |
| Accès des passagers | Application iPhone et page web, sans compte obligatoire | Acceptée | [0003](adr/0003-iphone-et-page-web.md) |
| Technique de l'application | Web installable, livré aussi dans une coque iPhone | Acceptée | [0004](adr/0004-application-web-et-coque-iphone.md) |
| Fonctionnement sans serveur | Un noyau commun, deux modes | Acceptée | [0005](adr/0005-noyau-commun-et-mode-autonome.md) |
| Données et serveur | PostgreSQL, un serveur Node.js sans cadriciel | Acceptée | [0006](adr/0006-postgresql-et-serveur-sans-cadriciel.md) |
| Cartes | IGN, OpenFreeMap et MapLibre | Acceptée | [0007](adr/0007-cartographie-ouverte.md) |
| Attribution des courses | Règles fixes et affichées, aucun score | Acceptée | [0008](adr/0008-attribution-par-regles-publiees.md) |
| Paiement | Hors de la plateforme dans la première version | Acceptée | [0009](adr/0009-paiement-hors-de-la-plateforme.md) |
| Usage principal | Départ immédiat, porté par les retours ouverts | Acceptée | [0010](adr/0010-depart-immediat-sur-la-carte.md) |
| Navigation | La carte pour seule entrée ; le reste dans « Mon activité », sans rien supprimer | Acceptée | [0011](adr/0011-carte-comme-entree-unique.md) |
| Temps réel | Un moteur, trois hôtes, WebSocket sur le serveur | Acceptée | [0012](adr/0012-un-moteur-trois-hotes.md) |
| Visibilité des voitures | Différée et sans disponibilité avant une réservation | À confirmer par un avocat | [0013](adr/0013-ce-que-montre-la-carte-avant-reservation.md) |
| Essai sans serveur | Salon chiffré par relais public | Acceptée pour les essais | [0014](adr/0014-salon-d-essai-chiffre.md) |
| Fidélité | Un seul livre de points, client et chauffeur ; un kilomètre acquis vaut un point | Acceptée | [0015](adr/0015-des-kilometres-aux-points.md) |
| Suivi par un proche | Un lien sans compte, par jeton ou chiffré par relais | Acceptée | [0016](adr/0016-suivi-par-un-proche.md) |
| Note de conduite | Calculée dans le téléphone, sans effet sur l'accès aux courses | Acceptée | [0017](adr/0017-la-note-de-conduite-informe.md) |
| Données des tableaux de bord | Le contrat de l'API, par le lien de la carte | Acceptée | [0018](adr/0018-un-seul-contrat-pour-la-carte.md) |

## Décisions de moindre portée

| Sujet | Choix | Raison |
|---|---|---|
| Une ou deux applications | Une seule, avec un espace client et un espace chauffeur | Un chauffeur est aussi un client, et une seule publication suffit |
| Compte du passager | Facultatif | Le passager arrive par le code d'un chauffeur ; chaque champ demandé en fait perdre |
| Notes données par les passagers | Aucune | Une note pénalise sans expliquer. La conduite se mesure, avec sa marge ; un signalement est lu par une personne. |
| Jour et nuit | La carte suit l'heure du soleil à Paris, ou le choix de la personne | L'image de référence est nocturne ; le chauffeur a besoin d'un écran lisible au soleil |
| Services publics | Un second service part quand le premier tarde de plus de 1,2 seconde | Le 24 décembre 2026, le service d'adresses de l'IGN n'a pas répondu pendant un contrôle : la recherche était bloquée |
| Deux types de cartes | MapLibre, et un plan dessiné par l'application quand l'accélération graphique manque | La carte est l'accueil : elle ne peut pas être vide |
| Langue | Français seulement | Le test se déroule en Île-de-France. Les textes seront à extraire avant une seconde langue. |
| Droits sur le code | Tous droits réservés | La licence est à choisir par le porteur du projet |

## Questions ouvertes

| Question | Qui décide | Avant |
|---|---|---|
| Le nom définitif | Porteur du projet | Toute communication au public |
| Rendre le dépôt privé ou choisir une licence | Porteur du projet | L'ouverture du test |
| La société, l'assurance et l'inscription au registre des opérateurs | Porteur du projet, avec un conseil juridique | La première course payée par l'intermédiaire de ROBERT |
| Le prestataire de paiement | Après le test terrain | Le pilote |

## Écrire une fiche

Copier [le modèle](adr/0000-modele.md), prendre le numéro suivant, l'ajouter au tableau ci-dessus. Une décision remplacée garde sa fiche, avec un lien vers la nouvelle.
