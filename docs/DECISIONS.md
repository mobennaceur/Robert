# Registre des décisions

Les choix structurants ont chacun une fiche, un ADR, qui donne le contexte, les options écartées et le fait qui conduirait à revenir dessus. Le plan validé le 23 décembre 2026 a rendu définitives les décisions 1 à 3, proposées en phase 1.

| Sujet | Décision | Statut | Fiche |
|---|---|---|---|
| Premier marché | Réservation deux heures à l'avance au moins | Acceptée | [0001](adr/0001-reservation-a-l-avance.md) |
| Rémunération | 4, 15 ou 20 % selon l'origine du client, plafond de 249 € par mois | Hypothèse, à confirmer par le test | [0002](adr/0002-commission-selon-origine.md) |
| Accès des passagers | Application iPhone et page web, sans compte obligatoire | Acceptée | [0003](adr/0003-iphone-et-page-web.md) |
| Technique de l'application | Web installable, livré aussi dans une coque iPhone | Acceptée | [0004](adr/0004-application-web-et-coque-iphone.md) |
| Fonctionnement sans serveur | Un noyau commun, deux modes | Acceptée | [0005](adr/0005-noyau-commun-et-mode-autonome.md) |
| Données et serveur | PostgreSQL, un serveur Node.js sans cadriciel | Acceptée | [0006](adr/0006-postgresql-et-serveur-sans-cadriciel.md) |
| Cartes | IGN, OpenFreeMap et MapLibre | Acceptée | [0007](adr/0007-cartographie-ouverte.md) |
| Attribution des courses | Règles fixes et affichées, aucun score | Acceptée | [0008](adr/0008-attribution-par-regles-publiees.md) |
| Paiement | Hors de la plateforme dans la première version | Acceptée | [0009](adr/0009-paiement-hors-de-la-plateforme.md) |

## Décisions de moindre portée

| Sujet | Choix | Raison |
|---|---|---|
| Une ou deux applications | Une seule, avec un espace client et un espace chauffeur | Un chauffeur est aussi un client, et une seule publication suffit |
| Compte du passager | Facultatif | Le passager arrive par le code d'un chauffeur ; chaque champ demandé en fait perdre |
| Notes et commentaires | Aucun | Une note pénalise sans expliquer. Un signalement est lu par une personne. |
| Mode sombre | Par défaut, avec un mode jour | L'image de référence est nocturne ; le chauffeur a besoin d'un écran lisible au soleil |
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
