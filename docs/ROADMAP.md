# Feuille de route

Chaque étape se termine par une décision. La suivante ne commence que si les critères sont atteints.

| Étape | Contenu | Décision à la fin |
|---|---|---|
| **Version 0.4, aujourd'hui** | Carte vivante et cinq piliers : Green, Safe, Driver Score, Driver Life, Rewards | Prête pour des essais entre proches |
| **Version 0.4.x** | Mesure de la conduite essayée sur route, serveur de limitations de vitesse, sorties de spectacles à l'écran | La note se confirme-t-elle sur route ? |
| **Essai à quelques téléphones, 2 semaines** | Salon, puis serveur, avec deux ou trois chauffeurs connus | La carte se comprend-elle sans explication ? |
| **Test terrain, 8 semaines** | Une direction, l'est parisien par exemple, et les chauffeurs qui l'empruntent | Une demande sur deux trouve-t-elle un retour ? |
| **Version 0.5** | Position écran éteint, comptes vérifiés, paiement en ligne | Prête pour des inconnus |
| **Pilote, 6 mois** | Trois directions, 100 chauffeurs | Les chauffeurs reviennent-ils sans qu'on les relance ? |
| **Version 1.0** | Portail pour les entreprises et les lieux, facturation électronique, App Store et Google Play | Étendre à une seconde ville |

Les seuils du test sont dans la [vision](VISION_ROBERT_V2.md#mesures-de-réussite).

## À faire avant le premier jour du test

1. Essayer le salon entre deux vrais iPhones, dans la rue, une dizaine de minutes.
2. Installer le serveur ([DEPLOYMENT.md](DEPLOYMENT.md#2-un-serveur)), puis refaire l'essai avec deux comptes.
3. Trancher le nom et décider si le dépôt reste public.
4. Faire relire par un juriste l'affichage de la carte, le statut de l'opérateur, l'assurance et les données personnelles. La liste est dans [COMPLIANCE.md](COMPLIANCE.md).
5. Faire une course à blanc avec chaque chauffeur, du retour ouvert à la facture.

## Version 0.5, ordre proposé

L'ordre dépendra de ce que diront les dix chauffeurs. À ce jour :

| Priorité | Fonction | Pourquoi | Ce qui bloque |
|---|---|---|---|
| 1 | Position partagée téléphone verrouillé | À l'approche, le client perd le suivi dès que le chauffeur ouvre Waze. À bord, son propre téléphone prend le relais | Compte Apple Developer, composant Swift |
| 2 | Vérification du téléphone et de l'e-mail, mot de passe oublié | Sans elle, un inconnu peut réserver au nom d'un autre | Service d'envoi de SMS et d'e-mails |
| 3 | Paiement en ligne | Garantir le chauffeur en cas d'absence du client | Société, contrat avec un prestataire agréé |
| 4 | Facturer aux lieux la part qu'ils prennent en charge | La somme est déjà déduite et inscrite sur la course | Conditions à écrire avec les premiers lieux |
| 5 | Alerter un proche sans geste | Le message part aujourd'hui de la main du client | Service de SMS |
| 5 bis | Astreinte pour les alertes et les dossiers graves | Safe prévient les proches ; personne ne répond au nom du service | Recrutement ou prestataire, procédures relues par un avocat |
| 5 ter | Première offre partenaire pour les chauffeurs | Les achats groupés comptent les intéressés | Un contrat signé |
| 6 | Cotisations sociales des indépendants | Obligation des plateformes à partir de 2027 | Modalités à suivre avec l'Urssaf |
| 7 | Durées de trajet calées sur les courses réelles | Les coefficients de circulation sont des hypothèses | Données du test |

## Fonctions écartées pour l'instant

| Idée | Raison |
|---|---|
| Notes données par les passagers | Une impression, sans fait vérifiable. La conduite est mesurée, avec sa marge |
| Suspension automatique d'un chauffeur | Une décision sur un revenu appartient à une personne |
| Enregistrement sonore à bord | Il touche deux personnes et des lieux privés ; à étudier avec un juriste |
| Mise aux enchères des courses | Tire les prix vers le bas, contre l'intérêt des chauffeurs |
| Abonnement payant pour les clients | Aucun besoin exprimé ; à réexaminer avec les données de fidélité |
| Assistant conversationnel | N'améliore ni la réservation ni la conduite |
