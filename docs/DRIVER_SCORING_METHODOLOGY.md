# Méthode de la note de conduite

Comment la note se calcule, pourquoi ces poids, et ce que la mesure ne permet pas de dire. Code : [`core/drive/`](../core/drive/).

## Chaîne de calcul

1. **Mesurer.** Une fois par seconde : position, vitesse Doppler, précision annoncée, cap. Le capteur de mouvement donne en plus l'accélération horizontale.
2. **Nettoyer.** Une mesure datée à plus d'une minute de l'heure du téléphone prend l'heure de sa réception. Une mesure à plus de 30 m de précision est écartée. Un trou de plus de 3,2 s coupe le calcul. Une pointe isolée est effacée par une médiane sur trois mesures.
3. **Repérer.** Freinage, démarrage, virage, excès de vitesse.
4. **Écarter.** Freinage d'urgence isolé, événement contesté.
5. **Rapporter.** Chaque partie devient un taux : par 100 km, par heure, ou en part du temps.
6. **Noter.** Une droite entre un taux qui donne tous les points et un taux qui n'en donne aucun.
7. **Encadrer.** Une fourchette à 90 %, calculée sur le nombre d'événements observés.

Le calcul se fait dans le téléphone. Seuls le résumé et les événements en sortent.

## Seuils de détection

| Événement | Seuil | Compte double |
|---|---:|---:|
| Freinage | 3,0 m/s² | 4,5 m/s² |
| Démarrage | 3,0 m/s² | 4,5 m/s² |
| Virage | 3,6 m/s² | 4,5 m/s² |
| Excès de vitesse | 5 km/h au-dessus d'une limitation documentée, pendant 3 s | Poids 3 au-delà de 20 km/h, 6 au-delà de 30 |

Une étude de 2026 sur des trajets réels place les événements brusques vers 0,6 g au freinage, 0,5 g à l'accélération et 0,47 g en virage, avec des boîtiers rapides ([arXiv 2608.16913](https://arxiv.org/abs/2608.16913)). Une mesure par seconde lisse les pointes : nos seuils sont donc plus bas, autour de 0,3 à 0,37 g. C'est un choix de départ, à vérifier sur route avec un boîtier de référence.

## Pondération

| Partie | Poids | Tous les points | Aucun point | Pourquoi ce poids |
|---|---:|---|---|---|
| Vitesse | 30 | 0 | 0,12 du temps, selon l'excès | Elle décide de la gravité d'un choc, et intervient dans près d'un tiers des accidents mortels |
| Freinage | 25 | 1 pour 100 km | 16 pour 100 km | Un freinage marqué dit une distance trop courte ou une anticipation tardive |
| Souplesse | 20 | 2 pour 100 km | 24 pour 100 km | Démarrages et virages : confort du passager, usure, énergie |
| Régularité | 15 | 0,13 m/s² de relance | 0,32 m/s² | Une conduite en à-coups consomme plus, sans arriver plus tôt |
| Attention | 10 | 2 appuis par heure | 30 appuis par heure | Écrire en roulant multiplie par 23 le risque d'accident, selon la Sécurité routière |

La vitesse pèse le plus car ses conséquences sont les plus graves. L'attention pèse peu, malgré un risque très élevé, parce que la mesure est faible : l'application ne voit que les appuis sur son propre écran. Le poids suit donc le risque et la qualité de la mesure.

Sources : [Sécurité routière, téléphone au volant](https://www.securite-routiere.gouv.fr/sites/default/files/2025-05/atelier-mecanique-accident-telephone-volant.pdf) ; [Michelin Mobility Intelligence, causes des accidents](https://mobilityintelligence.michelin.com/fr/comprendre-les-causes-majeures-des-accidents-routiers) ; [revue sur la mesure de la conduite par téléphone, arXiv 1611.03618](https://arxiv.org/abs/1611.03618).

## Limitations de vitesse

Une limitation porte toujours l'une de ces deux mentions.

| Mention | Origine | Usage |
|---|---|---|
| Documentée | Lue dans une base qui la rattache à cette rue | Compte dans la note |
| Supposée | Déduite d'une règle générale, par exemple 30 km/h à Paris | Affichée, jamais comptée |

Si moins de 40 % du temps de conduite se passe sur des rues documentées, la vitesse sort du calcul. Les 70 points restants sont alors ramenés à 100, et l'écran le dit. Le port est `SpeedLimits` ; l'adaptateur pour Valhalla et ses conditions d'usage sont décrits dans [SERVICES_EXTERNES.md](SERVICES_EXTERNES.md).

## Freinage d'urgence

Un freinage de 4,5 m/s² ou plus, sans autre événement dans les deux minutes qui précèdent, ressemble à un obstacle imprévu. Il est gardé, montré, et ne coûte rien. Freiner fort pour éviter quelqu'un ne doit jamais faire hésiter un chauffeur.

Une série de freinages forts compte : la règle épargne l'exception, pas l'habitude.

## Incertitude

Un comptage de *n* événements se connaît à racine de *n* près. L'erreur de chaque partie en découle, puis celle de la note. Peu de kilomètres donnent une large fourchette.

| Distance | Conduite souple | Conduite ordinaire | Conduite pressée |
|---:|---:|---:|---:|
| 20 km | 96, entre 77 et 100 | 58, entre 26 et 90 | 34, entre 0 et 79 |
| 100 km | 96, entre 92 et 100 | 61, entre 49 et 72 | 34, entre 11 et 58 |
| 600 km | 96, entre 95 et 97 | 61, entre 56 et 65 | 34, entre 25 et 44 |
| 1 500 km | 96, entre 95 et 96 | 60, entre 58 et 63 | 34, entre 29 et 40 |

Ces valeurs viennent du moteur appliqué aux conducteurs de la simulation, dont les habitudes ont été mesurées par `tools/habitudes.ts`. La note repose sur les 60 derniers jours.

## Ce que la mesure ne dit pas

- Ni la météo, ni le trafic, ni l'état de la route. Un parcours plein de feux donne plus de freinages qu'une voie rapide.
- Ni le port de la ceinture, ni l'alcool, ni la fatigue. La pause est conseillée à part, sur la durée de service.
- Ni les infractions. La vitesse d'un GPS n'est pas homologuée.
- Ni la comparaison entre deux villes : les seuils valent pour une conduite urbaine.

## Équité

| Risque | Réponse |
|---|---|
| Un téléphone ancien mesure plus mal | Mesures imprécises écartées, fourchette plus large, jamais de points perdus pour une absence de mesure |
| Un quartier demande plus de freinages | Conseil et classe sur 60 jours, tous quartiers mêlés. À étudier sur données réelles avant l'ouverture |
| Une erreur de la base des limitations | Contestation « limitation fausse », à effet immédiat |
| Une décision sans personne | Aucune sanction n'est liée à la note |

La directive européenne sur le travail de plateforme exige une surveillance humaine des systèmes automatisés et un droit à l'explication. Le détail affiché, la contestation et la réponse écrite d'une personne vont dans ce sens. Un avocat doit le confirmer avant l'ouverture : [COMPLIANCE.md](COMPLIANCE.md).

## Validation avant tout usage réel

1. Trente chauffeurs volontaires, quatre semaines, avec un boîtier de référence dans dix voitures.
2. Taux d'accord entre téléphone et boîtier : 80 % des événements forts retrouvés, moins de 10 % de faux.
3. Écart entre deux téléphones dans la même voiture : moins de 4 points sur 200 km.
4. Relevé des contestations acceptées, par motif et par modèle de téléphone.
5. Réglage des seuils, puis publication des nouveaux seuils avec leur date.

Tant que cette validation n'est pas faite, la note reste informative et les avantages liés à la conduite restent modestes.
