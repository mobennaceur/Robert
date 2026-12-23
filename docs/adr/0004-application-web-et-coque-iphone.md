# ADR 0004 : une application web installable, livrée aussi dans une coque iPhone

- Statut : accepté
- Date : 23 décembre 2026

## Contexte

Le cahier des charges demande d'étudier Swift et SwiftUI, vise l'iPhone d'abord et veut rester ouvert à Android. Il demande aussi que le porteur du projet garde la main sur son code et ses publications. Il n'a pas de Mac ni, à ce jour, de compte Apple Developer. Une page de réservation sur le web est de toute façon nécessaire (ADR 0003).

| Critère | SwiftUI | Application web et coque iPhone |
|---|---|---|
| Installer sur un iPhone aujourd'hui | Compte Apple et TestFlight obligatoires | Par Safari, tout de suite |
| Page de réservation des passagers | À écrire en plus | La même application |
| Android | Une seconde application | Le même code |
| Règles de prix et de facturation | Réécrites en Swift, à tenir identiques au serveur | Exécutées telles quelles, un seul jeu d'essais |
| Position du chauffeur téléphone verrouillé | Oui | Non sans composant Swift |
| Notifications, carte, partage, appareil photo | Oui | Oui, une fois l'application installée |
| Fluidité, gestes du système | Excellente | Bonne, à surveiller sur les téléphones anciens |

## Décision

Écrire l'application en TypeScript avec Preact. La publier sur le web, installable depuis Safari, et la livrer aussi dans un paquet iPhone construit avec Xcode. Écrire en Swift les fonctions que le web n'offre pas, une par une, quand l'usage les justifie.

## Options écartées

**SwiftUI seul.** C'est le meilleur choix pour la conduite, le jour où le chauffeur aura besoin d'un suivi en arrière-plan sur tout son service. Il retarderait le test terrain et imposerait d'écrire deux fois les règles.

**React Native et Flutter.** Ils demandent aussi un compte Apple pour installer l'application, et laissent la page web à part.

## Conséquences

Le test terrain peut commencer sans App Store. En échange, une limite pèse sur le chauffeur : sa position n'est partagée que si l'application reste à l'écran. L'écran le dit, et le lien vers Plans, Google Maps ou Waze prévient avant de partir.

La coque charge ses pages depuis son paquet, sans rien demander à Internet. L'outil en ligne de commande de Capacitor n'est pas utilisé, car il dépend d'une bibliothèque vulnérable ; `tools/ios.mjs` le remplace en trente lignes.

## Condition de révision

Le test montre que les chauffeurs perdent des courses ou des clients faute de suivi en arrière-plan : écrire ce composant en Swift. Si trois fonctions ou plus doivent l'être, reprendre l'espace chauffeur en SwiftUI, sur la même API.
