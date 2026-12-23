# Vision de ROBERT, version 2

Ce document remplace `VISION.md` pour tout ce qui concerne le produit. Il part de l'[audit de la version 0.2.0](AUDIT_VERSION_ACTUELLE.md).

## Ce que devient ROBERT

Les applications de VTC montrent où se trouvent les voitures. ROBERT montre où elles vont.

Chaque voiture du réseau a une direction, dessinée sur la carte comme un ruban. Un client qui va dans le même sens monte à bord et paie moins cher. Le chauffeur gagne de l'argent sur un trajet qu'il faisait à vide.

## Le fait de départ

Après chaque course, un VTC sans nouvelle réservation doit rentrer à sa base ou se garer hors de la chaussée ([ministère chargé des transports](https://www.ecologie.gouv.fr/politiques-publiques/taxi-vtc-reglementation-transports-publics-particuliers-personnes)). La loi crée donc un retour après chaque course.

Ce retour coûte cher : une étude parisienne publiée en 2021 par une organisation de taxis chiffre à [37 % la part du temps de conduite d'un VTC passée à vide](https://unit-taxi.com/wp-content/uploads/2021/04/le-marche-des-taxis-et-vtc-parisiens-et-la-pandemie-covid-19-fev21.pdf). La source est partie prenante et le chiffre a cinq ans ; le test terrain devra le mesurer à nouveau.

Un retour se connaît à l'avance. Dès qu'un chauffeur a pris un client, l'heure et le lieu de sa dépose sont prévus, et sa direction ensuite aussi. ROBERT dispose de dix à trente minutes pour la vendre.

Le transport routier et l'aviation d'affaires vendent leurs retours à vide depuis longtemps. Une recherche rapide n'a trouvé personne qui le propose aux passagers d'une ville, sur une carte.

## L'hypothèse a été testée par le calcul

Le modèle tire au hasard des demandes et des chauffeurs, à Paris et en petite couronne. Une demande est servie si un retour passe la prendre en moins de 15 minutes, sans ajouter plus de 10 minutes à vide au chauffeur. Six chauffeurs sur dix ouvrent leur retour.

| Chauffeurs actifs au même moment | Toutes directions | Vers l'est seulement |
|---:|---:|---:|
| 20 | 27 % | 47 % |
| 50 | 54 % | 75 % |
| 100 | 76 % | non calculé |

Dans les cas servis, le temps à vide du chauffeur baisse de 8 à 11 minutes et le client attend 8 à 10 minutes.

Ces chiffres dépendent d'hypothèses écrites dans [`tools/etudes/retours.mjs`](../tools/etudes/retours.mjs) : lieux d'activité, domiciles des chauffeurs, vitesses. Ils donnent un ordre de grandeur et une conclusion pratique : **le réseau se lance direction par direction**.

## Les questions posées, et ce qui y répond

**Pourquoi un client choisirait-il ROBERT ?** Pour payer moins sans que le chauffeur y perde. Un retour se vend environ 30 % sous le prix normal. Il voit aussi à qui il a affaire : un prénom, une voiture, une direction.

**Pourquoi un chauffeur y viendrait-il ?** Pour ses retours, que les autres applications ne lui paient pas. ROBERT ne lui demande pas de choisir : il garde ses autres plateformes et ouvre son retour quand il rentre.

**Qu'est-ce que les autres n'ont pas compris ?** Que le trajet suivant du chauffeur est aussi un produit. Ils cherchent la voiture la plus proche ; la bonne voiture est souvent celle qui va dans le bon sens.

**Comment une course devient-elle plus qu'un déplacement ?** Le lieu d'arrivée peut en payer une partie. Un restaurant, un théâtre ou une clinique préfère financer une venue plutôt qu'un affichage.

**Comment un chauffeur gagne-t-il de l'argent autrement ?** En vendant ses retours, en touchant un arrêt chez un commerçant, en construisant une clientèle qu'il pourra transmettre.

**D'où viennent les revenus de ROBERT, hors commission ?** Des lieux qui paient à la venue constatée, des établissements qui reçoivent des voyageurs, des entreprises. Le détail figure dans le modèle économique.

**Pourquoi en parler autour de soi ?** Un client qui partage sa direction fait baisser le prix de tous ceux qui vont par là. Un chauffeur qui invite un confrère de son quartier double les retours de son secteur.

**Pourquoi rester ?** Le client retrouve les visages de son trajet quotidien. Le chauffeur accumule une clientèle qui lui appartient.

## Trois piliers

**Les directions.** Chaque chauffeur a un ruban : son retour, son prochain rendez-vous, ou la direction qu'il choisit. C'est le cœur de la carte et la seule chose que ROBERT doit réussir mieux que tout le monde.

**Les destinations.** Un lieu peut prendre en charge une part du trajet. La publicité devient un avantage visible au moment de choisir, payé seulement si la personne vient.

**La clientèle.** Le client garde ses chauffeurs, le chauffeur garde ses clients. Ce principe de la première version reste.

## Ce que la carte montre

La loi impose une distinction, et la confidentialité en impose une autre.

| Moment | Ce que voit le client | Ce que voit le chauffeur |
|---|---|---|
| Avant toute demande | Les voitures en ville, sans nom ni disponibilité ; les directions ouvertes, départ estompé | Le nombre de personnes connectées par alvéole de 500 m, à partir de cinq |
| Recherche | Des chauffeurs, leur délai et leur prix, sans leur position | L'alvéole de la personne qui cherche |
| Demande publiée | La même chose, avec les réponses | L'alvéole, la destination, le gain |
| Course acceptée | La voiture, en direct | Le point exact de rendez-vous |
| À bord | Son trajet, partageable | Son trajet |

Un taxi, lui, a le droit de montrer à la fois sa position et sa disponibilité. Le registre public des taxis disponibles est [suspendu depuis le 12 juin 2026](https://entreprendre.service-public.gouv.fr/vosdroits/F22127?language=fr). ROBERT peut leur rendre cette visibilité, et gagner des voitures en direct sur sa carte. C'est l'étape qui suit le lancement avec les VTC.

## Ce que ROBERT abandonne

- Les kilomètres, les niveaux et les missions. Ils récompensaient l'usage sans améliorer le trajet.
- La réservation obligatoire deux heures à l'avance. Le départ immédiat devient l'usage principal, la réservation reste possible.
- Les onglets et les écrans de liste comme point d'entrée.
- L'idée de tout proposer. Les leaders ajoutent [hôtels, bateaux et voyages](https://www.journaldugeek.com/2026/05/06/uber-boat-hotels-taxis-volants-uber-veut-devenir-lapplication-unique-pour-tous-vos-deplacements/) à leurs applications ; ROBERT se limite au trajet et à ce qu'il rend possible.

## Lancement

1. Choisir une direction. L'est parisien convient : beaucoup de chauffeurs y habitent, et les retours s'y font à vide.
2. Réunir 80 à 100 chauffeurs de cette direction, pour en avoir 20 à 25 actifs au même moment. Le rapport d'un sur quatre est une hypothèse.
3. Ouvrir aux clients le départ depuis Paris vers cette direction, sans promettre le reste.
4. Ajouter une deuxième direction quand une demande sur deux trouve un retour dans la première.

## Mesures de réussite

| Mesure | Seuil pour continuer |
|---|---|
| Demandes qui trouvent un retour, dans la direction ouverte | 50 % |
| Temps à vide du chauffeur, par rapport à sa semaine de référence | moins 15 % |
| Retours ouverts par les chauffeurs après une course | 6 sur 10 |
| Temps entre l'ouverture de l'application et la demande | moins de 20 secondes |
| Clients qui reviennent dans le mois | 4 sur 10 |

## Ce qui peut faire échouer

**Trop peu de voitures.** Sans densité, la carte est vide. D'où le lancement par direction, et un monde de simulation toujours signalé comme tel.

**Une règle de droit mal comprise.** L'affichage avant réservation a été conçu pour respecter le code des transports. Il doit être validé par un avocat avant l'ouverture au public, et il se règle dans la configuration, sans nouvelle version.

**Un concurrent qui copie.** L'affichage des directions se copie en quelques mois. La densité de chauffeurs d'un quartier, leur clientèle et les lieux partenaires se copient moins vite. L'avance se joue donc sur le terrain.

**Des chauffeurs qui préfèrent attendre une course pleine.** Un retour vendu moins cher doit rester meilleur que l'attente. L'application affiche le gain horaire, retour compris, avant toute réponse.
