# Feuille de route

Chaque étape se termine par une décision. La suivante ne commence que si les critères sont atteints.

| Étape | Contenu | Décision à la fin |
|---|---|---|
| **Version 0.2, aujourd'hui** | Application complète pour deux populations, serveur, documentation | Prête pour le test terrain |
| **Test terrain, 8 semaines** | 10 chauffeurs, leurs clients, 3 entreprises | Poursuivre, corriger le modèle ou arrêter |
| **Version 0.5** | Paiement en ligne, position en arrière-plan, comptes vérifiés | Prête pour des inconnus |
| **Pilote, 6 mois** | 100 chauffeurs en Île-de-France | Les chauffeurs reviennent-ils sans qu'on les relance ? |
| **Version 1.0** | Portail pour les entreprises, facturation électronique, App Store et Google Play | Étendre à une seconde ville |

Le test se juge sur des mesures faites par l'application, visibles dans « Pilotage ». Elles sont décrites dans les [exigences](PRODUCT_REQUIREMENTS.md#test-terrain).

## À faire avant le premier jour du test

1. Activer la publication du site ([une minute](DEPLOYMENT.md#1-lapplication-sur-github-pages)).
2. Trancher le nom et décider si le dépôt reste public.
3. Faire relire les conditions du test par un juriste : statut de l'opérateur, assurance, données personnelles. La liste est dans [COMPLIANCE.md](COMPLIANCE.md).
4. Choisir le mode : autonome pour commencer tout de suite, connecté pour essayer le relais entre confrères et le suivi en direct.
5. Faire une course à blanc avec chaque chauffeur, du premier contact à la facture.

## Version 0.5, ordre proposé

L'ordre dépendra de ce que diront les dix chauffeurs. À ce jour :

| Priorité | Fonction | Pourquoi | Ce qui bloque |
|---|---|---|---|
| 1 | Position partagée téléphone verrouillé | Le client perd le suivi dès que le chauffeur ouvre son guidage | Compte Apple Developer, composant Swift |
| 2 | Vérification du téléphone et de l'e-mail, mot de passe oublié | Sans elle, un inconnu peut réserver au nom d'un autre | Service d'envoi de SMS et d'e-mails |
| 3 | Paiement en ligne | Garantir le chauffeur en cas d'absence du client | Société, contrat avec un prestataire agréé |
| 4 | Cotisations sociales des indépendants | Obligation des plateformes à partir de 2027 | Modalités à suivre avec l'Urssaf |
| 5 | Durées de trajet calées sur les courses réelles | Les coefficients de circulation sont des hypothèses | Données du test |

## Fonctions écartées pour l'instant

| Idée | Raison |
|---|---|
| Course immédiate | Demande une densité que le réseau n'aura pas avant mille chauffeurs |
| Notes des chauffeurs | Contraires au positionnement, sources de contestations |
| Mise aux enchères des courses | Tire les prix vers le bas, contre l'intérêt des chauffeurs |
| Abonnement payant pour les clients | Aucun besoin exprimé ; à réexaminer avec les données de fidélité |
| Assistant conversationnel | N'améliore ni la réservation ni la conduite |
