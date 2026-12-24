# État des fonctions

Version 0.3.0, 24 décembre 2026. Chaque fonction porte un seul des cinq états ci-dessous. Une fonction passe à « opérationnelle » quand un essai automatique la prouve sur des données réelles.

| État | Sens |
|---|---|
| **Opérationnelle** | Fonctionne sur des données réelles, essai automatique à l'appui |
| **Partielle** | Utilisable, avec un manque écrit dans la dernière colonne |
| **Simulation** | N'existe que dans la ville fictive, toujours étiquetée |
| **Maquette** | Dessinée, sans code |
| **API externe** | Demande un service tiers ; la colonne dit s'il est relié |

**Où l'essayer.** Le site public n'a pas de serveur. On y trouve la simulation, le salon d'essai entre vrais téléphones et « Mon activité » en mode autonome. Le monde réel avec comptes et factures demande votre serveur, qui s'installe avec [DEPLOYMENT.md](DEPLOYMENT.md).

## Carte vivante, côté client

| Fonction | État | Preuve, ou ce qui manque |
|---|---|---|
| Ouvrir sur la carte de la ville | Opérationnelle | `test_live.py`, iPhone simulé |
| Voir les voitures bouger, électriques distinguées | Opérationnelle | Position différée de 20 secondes et sans nom, comme la loi l'impose avant une réservation |
| Voir les retours ouverts et leur direction | Opérationnelle | `live.test.ts` |
| Choisir une destination : texte, carte, appui long, étiquette | Opérationnelle | `test_every_control_answers` |
| Comparer trois propositions, avec prix ferme, délai et voiture | Opérationnelle | `live.test.ts` |
| Demander à une personne, ou à tous les chauffeurs proches | Opérationnelle | `live.test.ts` |
| Garder une demande publiée, téléphone verrouillé | Partielle | Demande un serveur et les notifications activées. Réception à constater sur un vrai iPhone |
| Suivre l'approche, puis son propre trajet | Opérationnelle | `test_together.py` |
| Signal de rencontre commun aux deux téléphones | Opérationnelle | `test_live.py` |
| Chauffeur qui attend que la porte se ferme | Opérationnelle | L'absence de réponse prévient le chauffeur |
| Prévenir un proche | Partielle | Texte prêt à envoyer depuis le téléphone. L'envoi automatique demande un service de SMS, non relié |
| Récit de route | API externe, reliée | Wikipédia, sans clé |
| Lieu qui paie une partie du trajet | Partielle | Montré, déduit du prix et inscrit sur la course. La somme n'est pas encore facturée au commerce. Sur le site public, les lieux sont inventés |

## Carte vivante, côté chauffeur

| Fonction | État | Preuve, ou ce qui manque |
|---|---|---|
| Quatre situations séparées : connectés, cherchent, demandent, en route | Opérationnelle | `live.test.ts`. Les simples connectés sont comptés à partir de cinq par secteur |
| Isoler une situation sur la carte | Opérationnelle | `test_driver_sells_the_way_home` |
| Voir les demandes, les prendre, les passer, rendre une course | Opérationnelle | `live.test.ts`, `live.test.ts` du serveur |
| Gain réel : net, trajets à vide, effet sur l'heure | Opérationnelle | Le coût de 18 centimes par kilomètre est une hypothèse |
| Suggestion de secteur, selon la demande et les confrères déjà sur place ; elle déconseille un trajet à vide inutile | Opérationnelle | `live.test.ts`. Le seuil est une hypothèse |
| Ouvrir son retour, avec remise et détour choisis | Opérationnelle | `live.test.ts` |
| Parkings du secteur | Partielle | Ouvre une recherche dans Plans. Aucune information sur les places libres |
| Être suivi pendant un guidage Waze, ou écran éteint | Partielle | iOS suspend une application web. Le suivi reprend au retour ; il demanderait un composant natif et un compte Apple Developer |
| Journée : courses, retours vendus, part de kilomètres à vide | Opérationnelle | `test_driver_sells_the_way_home` |

## Temps réel

| Fonction | État | Preuve, ou ce qui manque |
|---|---|---|
| Serveur WebSocket, courses inscrites en base avant d'être annoncées | Opérationnelle | `test/server/live.test.ts` |
| Reprise après une coupure de réseau ou un redémarrage | Opérationnelle | Même fichier |
| Milliers de connexions | Opérationnelle | 9 000 téléphones mesurés, voir [TESTS.md](TESTS.md#charge-du-temps-réel) |
| Salon d'essai chiffré, sans serveur | Partielle | Vérifié entre deux navigateurs et un relais local. Deux relais publics répondent depuis GitHub. Reste à constater entre deux vrais téléphones |
| Ville de 42 chauffeurs et 150 clients | Simulation | Même moteur que le réel, identifiants séparés |

## Services extérieurs

| Besoin | État | Service |
|---|---|---|
| Fond de carte | API externe, reliée | OpenFreeMap. Sans réponse, les rues de Paris embarquées prennent le relais |
| Adresses et itinéraires | API externe, reliée | Géoplateforme de l'IGN, puis Photon et OSRM si elle tarde |
| Notifications | API externe, reliée | Relais d'Apple, de Google et de Mozilla. Demande un serveur et deux clés |
| Paiement en ligne | API externe, non reliée | Prestataire agréé à choisir, après création de la société |
| Vérification du téléphone et de l'e-mail | API externe, non reliée | Service d'envoi à choisir |
| Événements et arrivées de trains | API externe, non reliée | Données ouvertes de Paris et de la SNCF, identifiées seulement |

## « Mon activité »

Réservation à l'avance, agenda, clientèle, tarif, factures, dossier et pilotage viennent de la version 0.2. Ils restent opérationnels et n'ont pas changé. Les kilomètres, les missions et les avantages y sont conservés, hors de la carte : voir l'[ADR 0011](adr/0011-carte-comme-entree-unique.md).

## Dessiné ou décrit, sans code

Cinq idées figurent dans les [maquettes](https://mobennaceur.github.io/Robert/maquettes.html) ou dans les documents de vision et n'ont pas encore de code : la commande vocale en conduite, l'alerte quand plusieurs retours s'ouvrent dans un quartier, le parking avec une borne libre, la descente choisie le long d'un retour, la comparaison de la journée avec la semaine précédente. Aucun écran de l'application ne les propose.

Les autres services du document d'innovations n'ont ni écran ni code.
