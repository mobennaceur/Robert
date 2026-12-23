# Audit de la version actuelle

Version auditée : 0.2.0, commit `37b7af3`, en ligne depuis le 23 décembre 2026 à 20 h 12.

Méthode : parcours du site publié comme un nouveau client, puis comme un chauffeur ; lecture du code et des mesures automatiques ; vérification des règles applicables aux demandes de la refonte.

## Conclusion

ROBERT 0.2.0 est un formulaire de réservation bien construit. Ce n'est pas une application de mobilité.

La carte occupe 2 écrans sur 33 et n'apparaît qu'une fois la course demandée. Un client ne voit aucun chauffeur, un chauffeur ne voit aucun client. Une course se réserve au moins deux heures à l'avance. Rien ne bouge tant que personne n'a rien demandé.

Corriger les écrans ne suffirait pas : l'application n'a pas de notion de présence, de direction ni de demande en cours. Il faut refaire la proposition, la navigation et l'interface, puis ajouter un moteur temps réel. Le noyau de règles, le serveur et la chaîne de contrôle se réutilisent.

| Domaine | État | Décision |
|---|---|---|
| Interface et hiérarchie visuelle | Générique, statique | Refaire |
| Navigation | Dispersée sur 33 adresses | Refaire |
| Expérience client | Formulaire, sans départ immédiat | Refaire |
| Expérience chauffeur | Agenda et listes, sans vue du terrain | Refaire |
| Cartographie | Absente des moments utiles | Refaire |
| Temps réel | Limité à une course en cours | Refaire |
| Architecture du noyau | Saine, incomplète | Étendre |
| Fonctions administratives | Complètes, mal placées | Déplacer |
| Innovation | Reprise des idées du premier brief | Repenser |
| Qualité du code | Bonne, écrans à jeter | Conserver le socle |

Échelle de gravité : **bloquant** empêche le produit de remplir sa promesse, **majeur** fait perdre des utilisateurs, **mineur** se corrige en passant.

## Interface

**1. L'application s'ouvre sur un choix de rôle.** Bloquant. Un visiteur voit un logo et quatre boutons. Rien ne montre une voiture, un délai ou un prix. Correction : ouvrir sur la carte, demander le compte seulement au moment de réserver.

**2. Tous les écrans ont la même forme.** Majeur. Champs, listes et cartes arrondies de même couleur se succèdent, côté client comme côté chauffeur. L'œil ne trouve ni priorité ni surprise. Correction : une carte plein écran et un seul panneau, dont le contenu suit la situation.

**3. Le ruban de l'identité sert de décor.** Majeur. Il encadre un formulaire, puis devient une barre de progression. Il ne porte aucune information que le texte ne donne déjà. Correction : le ruban devient le tracé des déplacements, donc l'information principale.

**4. L'action principale passe après le reste.** Majeur. Sur « Réserver », le bandeau d'essai et les raccourcis précèdent la question posée au client. Le prix et le bouton n'apparaissent qu'une fois quatre champs remplis.

**5. Les outils d'essai se mélangent au produit.** Majeur. Le « Banc d'essai » avance une horloge et ajoute des comptes fictifs. Il sert au développeur, pas à la personne qui juge l'expérience.

## Navigation

**6. Deux applications sous un même toit.** Majeur. Le client a trois onglets, le chauffeur en a quatre autres, et le compte ouvre un troisième niveau. Les repères appris d'un côté ne servent pas de l'autre.

**7. Les fonctions rares sont au même niveau que les fonctions vitales.** Majeur. « Avantages » occupe un onglet permanent alors que le suivi d'une course en cours se cherche dans une liste.

## Expérience client

**8. Aucun départ immédiat.** Bloquant. Le noyau impose 120 minutes entre la demande et le départ. Le besoin le plus courant, partir maintenant, n'est pas couvert.

**9. Une quinzaine de gestes pour une première réservation.** Bloquant. Rôle, trois champs, validation, deux recherches d'adresse, choix du jour et de l'heure, demande : aucun de ces gestes ne montre une voiture.

**10. Le client demande sans savoir à qui.** Bloquant. L'écran propose « Un chauffeur du réseau, le plus proche », sans visage, sans délai et sans position. Sans serveur, il n'y a même aucun chauffeur : la demande part par un lien à envoyer soi-même.

**11. L'attente est vide.** Majeur. Après l'envoi, l'écran affiche une heure limite de réponse et un tracé immobile.

**12. Les avantages ressemblent à un programme de points.** Majeur. Kilomètres, bons et missions vivent dans une page à part. Ils ne changent ni le trajet ni son prix au moment de décider.

## Expérience chauffeur

**13. Le chauffeur ouvre un agenda.** Bloquant. Il ne sait pas ce qui se passe autour de lui, ni combien de personnes cherchent une voiture.

**14. Les demandes arrivent en liste, sans carte.** Majeur. Le temps d'approche est écrit, mais rien ne montre où la course l'emmène ni ce qu'il fera ensuite.

**15. Le revenu affiché ignore les trajets à vide.** Majeur. « Net de prélèvement, avant vos charges » ne répond pas à la question du chauffeur : cette course vaut-elle mon heure, retour compris ?

**16. Aucune aide entre deux courses.** Majeur. L'attente et les retours à vide représentent une grande part de la journée. L'application n'en fait rien.

## Cartographie

**17. La carte est un écran secondaire.** Bloquant. Elle n'existe que dans le détail d'une course, côté client et côté chauffeur.

**18. Le fond de carte n'a pas de caractère.** Majeur. Il est lisible et sombre, sans relief ni typographie propre. Une capture d'écran ne permet pas de reconnaître ROBERT.

**19. Une seule source d'adresses.** Majeur. Le dernier essai sur iPhone simulé, ce soir, réussit 13 étapes sur 14. L'échec vient du service public d'adresses, qui n'a pas répondu. Sans lui, la réservation s'arrête. Correction : seconde source, lieux récents et point posé sur la carte.

## Temps réel

**20. Aucune présence.** Bloquant. Le serveur ne sait pas qui est connecté, où, ni dans quel état.

**21. La diffusion ne convient pas à des positions.** Bloquant. Chaque position est écrite en base, déclenche un signal, puis le téléphone du client relit la course par une nouvelle requête. Ce circuit suffit pour une course, pas pour des centaines de voitures.

**22. Une position ancienne s'affiche comme une position actuelle.** Majeur. L'heure de la position est enregistrée, mais le client n'est pas prévenu quand elle ne bouge plus.

**23. Le partage s'arrête quand l'écran s'éteint.** Majeur. C'est une limite du web sur iPhone. La levée demande une fonction native dans l'application iPhone.

**24. Le site en ligne n'a pas de serveur.** Bloquant pour une démonstration. Deux téléphones ne se voient pas : chacun travaille seul.

## Architecture et code

**25. Le modèle ne connaît que la course réservée.** Majeur. Un chauffeur n'a pas de direction, un client n'a pas d'intention. Ces deux notions portent la refonte.

**26. Le noyau commun est un bon choix.** À conserver. Les mêmes règles tournent dans le téléphone et sur le serveur, 90 essais les couvrent, et 57 autres couvrent le serveur.

**27. Les écrans sont liés à l'ancienne navigation.** Majeur. Sur 10 600 lignes d’interface, 6 700 décrivent des écrans, dont une minorité survivra.

**28. Les comptes ne prouvent pas une identité.** Majeur avant tout usage réel. L'adresse e-mail et le téléphone ne sont pas vérifiés.

## Innovation

**29. Les idées du premier brief ont été exécutées telles quelles.** Bloquant. Kilomètres, missions, bonus électrique, lieux à voir et commerces ont chacun leur écran. Aucun ne répond à la question : qu'est-ce que ROBERT fait que les autres ne font pas ?

## Règle de droit oubliée

**30. L'affichage des VTC avant réservation est encadré.** Bloquant pour une partie de la demande de refonte.

Le code des transports interdit d'informer un client, avant sa réservation, **à la fois** de la localisation et de la disponibilité d'un VTC situé sur la voie publique (article L. 3120-2, III, 1°). Annulée par le Conseil d'État en 2016, la sanction a été rétablie par le décret du 6 avril 2017 : contravention de 5e classe, [selon la réponse du ministère publiée le 22 mai 2025](https://www.senat.fr/questions/base/2025/qSEQ250303905.html). La même règle interdit à un VTC de circuler en quête de clients. `COMPLIANCE.md` ne mentionnait ni l'une ni l'autre.

Deux autres textes ouvrent une voie :
- après chaque course, un VTC doit [rentrer à sa base ou se garer hors de la chaussée](https://www.ecologie.gouv.fr/politiques-publiques/taxi-vtc-reglementation-transports-publics-particuliers-personnes), sauf nouvelle réservation. Chaque course produit donc un retour, connu d'avance ;
- un taxi peut, lui, montrer sa position et sa disponibilité. Le registre public qui servait à cela, le.taxi, est [suspendu depuis le 12 juin 2026](https://entreprendre.service-public.gouv.fr/vosdroits/F22127?language=fr).

La nouvelle conception part de ces deux faits. Un avocat devra confirmer les choix d'affichage avant l'ouverture au public.

## Ce qui est conservé, transformé, retiré

| Élément | Décision | Raison |
|---|---|---|
| Règles de prix, de facture, de conformité, de temps | Conservé | Testées, indépendantes des écrans |
| Serveur HTTP, comptes, base PostgreSQL, sauvegarde | Conservé | Sert de socle aux comptes et à l'historique |
| Signaux SSE | Remplacé pour le temps réel | WebSocket pour la présence, les positions et les demandes |
| Itinéraires et adresses de l'IGN | Conservé, doublé | Une seconde source prend le relais |
| Dossier, factures, tarif, clientèle, congés du chauffeur | Déplacé | Dans « Mon activité », hors du parcours de conduite |
| Écrans Réserver, Trajets, Avantages, Agenda, Demandes | Retirés | Remplacés par la carte et son panneau |
| Banc d'essai | Retiré | Remplacé par un monde de simulation séparé |
| Programme de kilomètres, bons et missions | Suspendu | Remplacé par des avantages qui changent le prix du trajet au moment de choisir |

Aucune fonction n'est supprimée sans décision écrite dans `docs/adr/`.
