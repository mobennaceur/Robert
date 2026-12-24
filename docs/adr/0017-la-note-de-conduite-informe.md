# ADR 0017 : la note de conduite informe, elle ne décide pas

- Statut : accepté
- Date : 24 décembre 2026

## Contexte

L'ADR 0008 exclut tout score de l'attribution des courses. Le brief demande une note de conduite. Les deux se concilient si la note n'a aucun effet sur l'accès au travail.

## Décision

- La conduite s'analyse dans le téléphone du chauffeur. La trace n'en sort pas.
- La note s'affiche avec sa fourchette. Une classe se lit sur le bas de la fourchette.
- Elle ouvre des points et des avantages. Elle ne change ni les courses reçues, ni leur ordre, ni la commission, ni le compte.
- Le client peut trier par conduite. C'est son choix, fait à chaque recherche.
- Une limitation de vitesse supposée ne compte jamais.
- Un événement contesté cesse de compter avant toute réponse.

## Options écartées

- **Une note donnée par les passagers.** Elle mélange la conduite, l'humeur et le prix, sans fait vérifiable.
- **Suspendre sous un seuil.** Une décision automatique sur un revenu, à partir d'une mesure imparfaite.
- **Envoyer la trace au serveur.** Une surveillance continue, pour un calcul que le téléphone sait faire.

## Conséquences

Un chauffeur à la conduite dangereuse n'est pas écarté par sa note. Il l'est par un dossier d'incident, étudié par une personne.

## Condition de révision

Une étude sur données réelles, avec un boîtier de référence. Voir [la validation prévue](../DRIVER_SCORING_METHODOLOGY.md#validation-avant-tout-usage-réel).
