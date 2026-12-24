# ADR 0013 : ce que la carte montre avant une réservation

- Statut : accepté pour la France, à faire confirmer par un avocat
- Date : 24 décembre 2026

## Contexte

La demande initiale était de montrer les chauffeurs disponibles à leur position réelle. L'article L. 3120-2, III, 1° du code des transports interdit d'informer un client, avant la réservation, à la fois de la localisation et de la disponibilité d'un VTC. Un taxi en a le droit. La sanction est une contravention de cinquième classe, selon la [réponse du ministère publiée le 22 mai 2025](https://www.senat.fr/questions/base/2025/qSEQ250303905.html).

## Décision

Le serveur porte un réglage, `ROBERT_DISPLAY`, à trois valeurs. Par défaut, `network` : les voitures circulent sur la carte sans nom ni disponibilité, avec 20 secondes de retard. La disponibilité n'apparaît que dans la liste des propositions, qui ne dit pas où se trouve la voiture. Une fois la course acceptée, la position exacte est partagée entre les deux personnes.

`directions` retire toute voiture. `exact` montre la position du moment ; il est réservé aux taxis et aux pays qui l'autorisent.

## Options écartées

Afficher tout et attendre une remarque : le risque porte sur chaque course, et sur les chauffeurs. N'afficher aucune voiture : la carte perdrait sa vie, alors que la loi vise la combinaison des deux informations.

## Conséquences

Le client voit une ville active et choisit une personne, sans pouvoir désigner une voiture sur la carte. Ce point surprend au premier abord ; la simulation permet de comparer les trois réglages.

## Condition de révision

Un avis juridique contraire sur le réglage `network`, une évolution du texte, ou l'arrivée de taxis partenaires.
