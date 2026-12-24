# ADR 0012 : un seul moteur temps réel, trois hôtes

- Statut : accepté
- Date : 24 décembre 2026

## Contexte

La carte doit fonctionner avec de vrais comptes, dans une simulation crédible, et entre quelques téléphones sans serveur. Écrire trois fois les règles de demande, de prix et de confidentialité garantirait des écarts entre elles.

## Décision

`core/live/world.ts` détient l'état et applique les règles. Il reçoit des ordres et rend des vues. `host.ts` relie des téléphones à ce monde par un transport : appel direct, WebSocket ou messages chiffrés. Le téléphone n'a aucune règle : il affiche ce qu'il reçoit.

Le serveur parle WebSocket avec la bibliothèque `ws`, seule dépendance ajoutée. L'état des courses est écrit dans PostgreSQL avant d'être annoncé ; les positions restent en mémoire.

## Options écartées

- **Les signaux HTTP de la version 0.2.** Ils vont du serveur vers le téléphone seulement ; chaque position aurait demandé une requête complète.
- **Une base de données temps réel hébergée** (Firebase, Supabase). Rapide à monter, mais les règles de visibilité y seraient écrites dans le langage d'un fournisseur, et les positions partiraient chez lui.
- **Redis entre plusieurs processus.** Inutile tant qu'un processus suffit.

## Conséquences

Une simulation prouve le vrai moteur. En échange, un monde tient dans un seul processus : l'arrêt du serveur interrompt les présences quelques secondes, et aucune course n'est perdue.

## Condition de révision

Un battement du monde qui dépasse la seconde. La mesure est au journal, chaque minute.
