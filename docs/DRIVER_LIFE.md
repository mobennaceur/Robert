# ROBERT DRIVER LIFE

Le tableau de bord du métier : ce que la voiture rapporte vraiment, où aller, ce qui arrive à échéance. Il sert entre deux courses, et même un jour sans course.

État de chaque fonction : [ETAT_DES_FONCTIONS.md](ETAT_DES_FONCTIONS.md).

## Rentabilité réelle

La question du chauffeur est « combien me reste-t-il de l'heure, une fois tout payé ? ». Le calcul est dans [`core/life/costs.ts`](../core/life/costs.ts).

```text
  prix payés par les clients
+ attentes, apports, visites, avantages
− prélèvements de la plateforme
− énergie        kilomètres roulés × consommation × prix du dernier trimestre
− entretien      dépenses de six mois réparties sur les kilomètres de six mois
− charges fixes  au prorata des jours
− cotisations    part du chiffre d'affaires
= ce qui reste, avant impôt sur le revenu
```

| Résultat | Sens |
|---|---|
| Par heure | Sur le temps en ligne, attente comprise |
| Par kilomètre | Sur tous les kilomètres, à vide compris |
| Coût du vide | Énergie et entretien des kilomètres sans client |
| Seuil au kilomètre | Prix client sous lequel une course fait perdre de l'argent |
| Ce que laisse une course | Affiché sur chaque demande, avant d'accepter |

**Une donnée absente n'est pas devinée.** Tant que le chauffeur n'a noté ni plein, ni assurance, ni loyer, l'écran dit ce que le résultat ne compte pas encore.

Les cotisations d'un micro-entrepreneur valent 21,2 % du chiffre d'affaires en 2026 ([economie.gouv.fr](https://www.economie.gouv.fr/micro-entreprises-quel-est-le-montant-de-vos-cotisations-sociales)). Une société ou une entreprise individuelle au réel saisit son propre taux.

## Comparer les plateformes

Un chauffeur travaille souvent avec plusieurs applications. Aucune ne lui montre ce que les autres lui laissent. Il recopie son relevé de la semaine : payé par les clients, prélevé, heures en ligne, kilomètres, courses. Le calcul est dans [`core/life/elsewhere.ts`](../core/life/elsewhere.ts).

1. Chaque plateforme porte les mêmes coûts au kilomètre et les mêmes cotisations.
2. Le résultat est ce qui reste par heure en ligne, avant les charges fixes, qui ne dépendent d'aucune plateforme.
3. Sous deux heures en ligne, l'écran dit qu'il ne peut pas conclure.
4. Le relevé s'ajoute au revenu, au montant à déclarer et au coût des kilomètres : le résultat du mois réunit toute l'activité.

ROBERT apparaît dans la même liste, à sa place, même quand il n'est pas premier. Quand le plafond mensuel de commission est atteint, la ligne le dit.

La saisie est manuelle : aucune plateforme n'ouvre ces données à un service tiers choisi par le chauffeur.

## Où aller maintenant

Le conseil compare rester et partir. Code : [`core/life/position.ts`](../core/life/position.ts).

Pour chaque secteur atteignable :

1. Demandes attendues par heure : demandes récentes, recherches converties à 13 %, sorties de spectacles et arrivées de trains.
2. Attente probable, partagée avec les chauffeurs déjà sur place.
3. Gain par heure : revenu net moyen d'une course, moins les kilomètres pour y aller, divisé par le temps d'y aller, d'attendre, d'approcher et de conduire.
4. Le conseil ne propose de bouger que si le gain dépasse 15 % et 2 € de l'heure, avec assez d'observations.

Le chauffeur lit les raisons : nombre de recherches, de demandes, de confrères sur place, sortie prévue. Il choisit. Refuser un conseil ne change rien pour lui.

**Le moteur rend des comptes.** Quand un conseil est suivi, l'attente réelle est mesurée. L'écran montre la moyenne promise et la moyenne constatée.

| Hypothèse | Valeur | Ce qui la corrigera |
|---|---|---|
| Une recherche devient une demande | 13 % | Journaux de la carte |
| Spectateurs qui prennent un VTC | 1,2 % | Attente constatée après les conseils |
| Voyageurs d'un train, d'un avion | 2 %, 3 % | Idem |
| Durée avant prise en charge | 4 min | Trajets enregistrés |

## Dépenses, carnet, échéances

- **Dépenses.** Dix natures, ponctuelles ou mensuelles. Un plein ou une recharge porte sa quantité : elle sert au coût, à la consommation réelle et au bilan carbone.
- **Carnet de bord.** Chaque service avec ses heures, ses kilomètres avec et sans client. Export CSV.
- **Échéances.** Pièces du dossier, entretien par date ou par kilomètres au rythme constaté, déclarations trimestrielles et cotisation foncière. La plus urgente s'affiche en tête. Chaque échéance donne un rappel quatorze jours avant, ou à l'approche du kilométrage, une seule fois.
- **Recharger, faire le plein.** Sur demande : bornes Belib' libres à moins de deux kilomètres, ou stations les moins chères à moins de cinq. Un toucher ouvre l'itinéraire dans Plans.
- **Fatigue.** Une pause est conseillée après deux heures de service, comme le recommande la Sécurité routière. Après dix heures, le conseil est de rentrer. Personne n'est déconnecté.

## Avantages et achats groupés

Une offre partenaire n'apparaît que si un contrat est signé (`ops.benefit`). En attendant, un chauffeur se joint à une famille d'achat : assurance, pneus, entretien, lavage, recharge, financement, comptabilité. Le nombre de chauffeurs intéressés sert d'argument à la négociation, et il s'affiche.

## Utile sans course

| Moment | Ce qui sert |
|---|---|
| Un matin de repos | Échéances, dépenses à noter, bilan de la semaine |
| Avant de sortir | Conseil de position, sorties prévues |
| Fin de trimestre | Montant à déclarer, export du carnet |
| Changement de voiture | Coût au kilomètre, seuil de rentabilité, bilan carbone |
| Semaine passée sur une autre plateforme | Relevé recopié en une minute, comparaison par heure |

## Données et opérations

| Donnée | Provenance | Table |
|---|---|---|
| Recettes, prélèvements | Grand livre des courses | `ledger` |
| Heures et kilomètres | Service enregistré par la carte | `shift` |
| Dépenses | Saisies | `expense` |
| Entretien | Liste usuelle, réglée par le chauffeur | `upkeep` |
| Relevés des autres plateformes | Recopiés par le chauffeur | `elsewhere` |
| Activité de la ville | Recherches et demandes comptées par alvéole de 500 m, oubliées après une heure | Mémoire du serveur |

`life.overview`, `life.days`, `life.expenses`, `life.expense`, `life.expenseRemove`, `life.upkeep`, `life.settings`, `life.elsewhere`, `life.elsewhereAdd`, `life.elsewhereRemove`, `life.benefits`, `life.interest`, `ops.benefit`. Détail : [API.md](API.md).

Le chauffeur est seul à voir ses dépenses et son résultat. Le pilotage n'a aucune opération pour les lire.

## Dépendances et coûts

| Besoin | Aujourd'hui | Source possible | Coût |
|---|---|---|---|
| Sorties de spectacles | Événements fictifs dans la simulation | Données ouvertes de la Ville de Paris | Gratuit, licence ouverte |
| Bornes de recharge | Affichées sur demande, à Paris | Belib', données ouvertes de Paris. Ailleurs : base nationale des bornes, sans disponibilité | Gratuit |
| Prix des carburants | Affichés sur demande, partout en France. Le coût au kilomètre garde le prix réel des pleins | Données publiques du ministère de l'Économie | Gratuit |
| Arrivées de trains | Événements fictifs dans la simulation | API SNCF | Gratuit avec une clé, dans une limite d'appels |
| Arrivées d'avions | Non prévu | Fournisseurs commerciaux | Payant |

État des adaptateurs : [SERVICES_EXTERNES.md](SERVICES_EXTERNES.md).

## Limites

- Le conseil a besoin d'activité. Avec peu de clients connectés, il dit qu'il ne sait pas et propose de rester.
- Les affluences publiées par les organisateurs sont rares ; une sortie sans affluence connue s'affiche, sans entrer dans le calcul.
- Le calcul donne une estimation de gestion. Il ne remplace pas une comptabilité.

## L'essayer

Côté chauffeur, onglet Life : cinq semaines d'activité fictive ont été écrites par les vraies opérations, puis le résultat est calculé dessus. Noter une dépense change aussitôt le revenu par heure.
