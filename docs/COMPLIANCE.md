# Conformité

Ce document relie les obligations connues à ce que fait l'application. Il est informatif : un avocat et un expert-comptable doivent le confirmer avant toute exploitation commerciale.

## Ce que l'application applique déjà

| Obligation | Traitement |
|---|---|
| Vérifier les pièces du chauffeur avant toute mise en relation | Sept pièces, vérifiées une par une par une personne. Une pièce refusée, absente ou périmée à la date de la course écarte le chauffeur, sans intervention |
| Justificatif de réservation préalable, [arrêté du 6 août 2025](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000052153206), en vigueur depuis fin octobre 2025 | Écran « Preuve de réservation » côté client et côté chauffeur : exploitant et coordonnées, SIREN, inscription au registre, client et téléphone, date et heure de réservation, date, heure et lieu de prise en charge ([liste vérifiée](https://www.weblex.fr/weblex-actualite/taxis-et-vtc-precisions-sur-la-reservation)) |
| Interdiction de prêter ou louer une [inscription au registre VTC](https://www.vtcsansfiltre.fr/vtc-2027) | Rappel à la saisie, inscription exigée au nom du chauffeur ou de sa société |
| Prix et prélèvements connus avant d'accepter | Revenu net affiché en premier, détail des prélèvements en un geste |
| Minimums du secteur par course, par heure et par kilomètre | Planchers du moteur de prix |
| Attribution des courses par des règles compréhensibles | Règles publiées ([ADR 0008](adr/0008-attribution-par-regles-publiees.md)), motif affiché sur chaque demande, aucune note |
| Facture | Émise au nom du chauffeur à la fin de la course, numéros continus, TVA de 10 % ou mention de franchise |
| Avant une réservation, ne pas montrer à la fois où se trouve un VTC et s'il est disponible (code des transports, article L. 3120-2, III, 1°) | Voitures différées de 20 secondes, sans nom ni disponibilité. Les propositions donnent un délai et un prix, jamais un lieu ([ADR 0013](adr/0013-ce-que-montre-la-carte-avant-reservation.md)). Un avocat doit confirmer cette lecture |
| Après une course, [rentrer à sa base ou se garer hors de la chaussée](https://www.ecologie.gouv.fr/politiques-publiques/taxi-vtc-reglementation-transports-publics-particuliers-personnes), sauf nouvelle réservation | Le retour ouvert part de cette obligation. La suggestion de secteur rappelle d'attendre hors de la rue et ouvre la liste des parkings |
| Position d'un client | Donnée au seul chauffeur qui a accepté. Avant, un secteur de 900 mètres. Les simples connectés sont comptés à partir de cinq personnes |
| Consentement séparé pour chaque usage | Contenus touristiques et avantages des commerces : deux accords distincts, retirables à tout moment |
| Accès, export et suppression des données | Boutons dans Compte. Les factures restent, sans le nom du client, pendant la durée légale |
| Durée d'accès aux coordonnées | Numéros de téléphone masqués le lendemain de la course. Les positions de la carte ne sont jamais écrites |

## Ce qui reste à faire avant d'exploiter

Ces points ne se règlent pas par du code.

1. **Statut de centrale de réservation.** Société, [déclaration annuelle](https://devenirtaxivtc.fr/devenir-vtc/obligations-plateformes/) et assurance professionnelle, avant la première course réelle. Une centrale non déclarée risque une amende de 15 000 €.
2. **Nom et marque.** Vérifier les droits sur le nom avant toute communication publique, avec un conseil en propriété industrielle.
3. **Paiement.** Passer par un prestataire de services de paiement agréé le jour où ROBERT encaisse pour un chauffeur. La version actuelle n'encaisse rien.
4. **Vente aux entreprises.** Décider qui vend la course, le chauffeur avec un mandat de facturation ou ROBERT en son nom. Ce choix fixe la TVA et la responsabilité.
5. **Données personnelles.** Analyse d'impact pour la géolocalisation et l'historique des trajets, registre des traitements, contrat de sous-traitance entre ROBERT et les chauffeurs.
6. **Affichage de la carte.** Faire valider le réglage `network`, et l'annonce publique d'un retour ouvert, par un avocat en droit des transports.
7. **Code présenté à bord.** Le montrer à un passager envoyé par une autre application peut enfreindre les conditions de celle-ci. L'application le rappelle au chauffeur.

## Calendrier

| Date | Obligation | Effet sur le produit |
|---|---|---|
| 1er janvier 2027 | [Prélèvement par la plateforme](https://www.vtcsansfiltre.fr/vtc-2027) des cotisations des micro-entrepreneurs | Non pris en charge. Le test commence avec des chauffeurs en société ou en entreprise individuelle |
| 2027 | [20 % de véhicules à faibles émissions](https://granderemise.com/blog/mandat-vtc-electrique-2027-etat-avancement-operateurs) pour les centrales d'une centaine de conducteurs ou plus | L'énergie du véhicule est enregistrée, la mission électrique oriente la demande |
| 1er septembre 2027 | [Facture électronique](https://www.vtcsansfiltre.fr/blog/facturation-electronique-vtc-2027) vers les clients professionnels | Format structuré à ajouter, avec raccordement à une plateforme agréée |
| 1er juillet 2028 | Plateforme [réputée fournisseur](https://www.vtcsansfiltre.fr/vtc-2027) pour la TVA des courses, sauf exceptions | Le régime de TVA de chaque chauffeur est déjà enregistré |

## Relation avec les chauffeurs

Cinq choix limitent le risque de requalification en salariat : le chauffeur fixe ses prix pour sa clientèle, un refus n'a aucune conséquence, aucune exclusivité n'est demandée, et les récompenses ne poussent pas au volume : la fidélité d'un chauffeur se compte en mois d'activité, l'avantage en euros s'échange une fois par semaine, aucun point n'ouvre l'accès aux courses. La note de conduite informe le chauffeur ; elle ne décide de rien. Ils ne le suppriment pas. La directive européenne 2024/2831 sur le travail de plateforme doit encore être transposée en France, et ses règles pourront changer ce document.
