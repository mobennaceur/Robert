# ADR 0005 : un noyau commun, qui sait fonctionner sans serveur

- Statut : accepté
- Date : 23 décembre 2026

## Contexte

Un test avec dix chauffeurs doit pouvoir commencer sans hébergement, sans abonnement et sans confier de données à un tiers. Le service complet, lui, demande un serveur. Écrire une maquette puis le vrai produit ferait payer deux fois le travail, avec des règles qui divergent.

## Décision

Écrire toutes les règles dans `core/`, sans dépendance. Les exécuter dans le téléphone en mode autonome, sur le serveur en mode connecté. Le contrat des opérations est le même.

Entre deux téléphones autonomes, la demande et la réponse voyagent dans des liens envoyés par SMS ou WhatsApp.

## Options écartées

Une maquette jetable : ses résultats ne vaudraient pas pour le produit. Un service hébergé du type Firebase ou Supabase : il ferait gagner du temps au départ et lierait les données, l'authentification et les règles à un fournisseur.

## Conséquences

Les mêmes parcours sont joués sur les deux magasins de données, ce qui a déjà révélé des erreurs dans les deux sens. Le mode autonome a des limites assumées : pas de suivi en direct entre deux téléphones, pas de relais réel entre confrères, une sauvegarde à faire soi-même.

## Condition de révision

Si le mode autonome n'est plus utilisé après le test terrain, le garder pour les essais et la formation, et cesser d'y ajouter des fonctions.
