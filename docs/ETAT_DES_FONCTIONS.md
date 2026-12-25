# État des fonctions

Version 0.4.1, 25 décembre 2026. Chaque fonction porte un seul des cinq états ci-dessous. Une fonction passe à « opérationnelle » quand un essai automatique la prouve sur des données réelles.

| État | Sens |
|---|---|
| **Opérationnelle** | Fonctionne sur des données réelles, essai automatique à l'appui |
| **Partielle** | Utilisable, avec un manque écrit dans la dernière colonne |
| **Simulation** | N'existe que dans la ville fictive, toujours étiquetée |
| **Maquette** | Dessinée, sans code |
| **API externe** | Demande un service tiers ; la colonne dit s'il est relié |

**Où l'essayer.** Le site public n'a pas de serveur. On y trouve la simulation, le salon d'essai entre vrais téléphones et « Mon activité » en mode autonome. Le monde réel avec comptes et factures demande votre serveur, qui s'installe avec [DEPLOYMENT.md](DEPLOYMENT.md).

## Les cinq piliers

Ils utilisent les mêmes opérations dans la simulation, dans un salon et sur un serveur. Dans la simulation, les données sont fictives et le calcul est le vrai.

### Green

| Fonction | État | Preuve, ou ce qui manque |
|---|---|---|
| Bilan d'une course : direct, amont, à vide compris, avec sa marge | Opérationnelle | `pillars.test.ts`, `test_an_electric_ride_earns_a_receipt_and_points`. Le bilan de l'écran est celui de la base (`test/server/live.test.ts`) |
| Calcul affiché ligne par ligne | Opérationnelle | Même essai |
| Émissions mesurées sur les pleins et les recharges | Opérationnelle | À partir de trois achats et de 300 km |
| Niveaux Starter à Elite | Partielle | Calculés et vérifiés. Le contrôle de la carte grise demande une personne |
| Tri des propositions par émissions | Opérationnelle | `live.test.ts` |
| Missions, défi collectif, historique | Opérationnelle | `town.test.ts` |
| Bilan par chauffeur, véhicule, énergie, période, entreprise, avec un fichier CSV | Opérationnelle | `pillars.test.ts`, `test_screens.py`. Écran « Bilan » des comptes entreprise |

### Safe

| Fonction | État | Preuve, ou ce qui manque |
|---|---|---|
| Veille du trajet : arrêt, détour, absence de progression, silence, descente ailleurs | Opérationnelle | `safe.test.ts`, `live.test.ts`. Les seuils sont des points de départ |
| Question au passager et au chauffeur, rappel, puis proche | Opérationnelle | `test_a_long_stop_is_questioned_then_help_is_asked` |
| Lien de suivi, page du proche, coupure | Opérationnelle | `test_together.py`, avec un serveur et par relais chiffré |
| Relais par le téléphone du passager quand celui du chauffeur se tait, à bord | Opérationnelle | `live.test.ts`, `town.test.ts`. À l'approche, personne ne peut prendre le relais |
| Envoi par SMS ou WhatsApp | Partielle | La messagerie s'ouvre avec le texte prêt ; la personne envoie. L'envoi automatique demande un prestataire |
| Alerte, code d'arrêt, code sous contrainte | Opérationnelle | L'alerte est inscrite en base avec sa position (`test/server/live.test.ts`) |
| Appel des secours | Partielle | Les numéros officiels se composent depuis le téléphone. **Aucune équipe ne suit les courses** |
| Dossiers d'incident, pièces, mise à l'écart | Partielle | Tout fonctionne. Les réponses demandent une équipe ; dans la simulation, elles sont jouées |

### Driver Score

| Fonction | État | Preuve, ou ce qui manque |
|---|---|---|
| Analyse d'une trace : freinages, démarrages, virages, régularité, attention | Opérationnelle | `drive.test.ts` |
| Note, fourchette, classes, évolution, conseil, contestation | Opérationnelle | `pillars.test.ts`, `test_a_driver_measures_contests_and_spends` |
| Enregistrement d'une vraie conduite par le téléphone | Partielle | Position et capteur de mouvement pendant le service, note calculée dans le téléphone, synthèse en base : `drive.test.ts`, `test_together.py` avec des positions injectées. Aucun trajet sur un vrai téléphone, et rien quand l'écran est éteint |
| Vitesse comparée à la limitation | API externe, non reliée | Adaptateur Valhalla écrit et essayé. Il demande l'adresse d'un serveur dans `ROBERT_LIMITS_URL`. Dans la simulation, les limitations viennent du plan embarqué |

### Driver Life

| Fonction | État | Preuve, ou ce qui manque |
|---|---|---|
| Ce qui reste par heure et par kilomètre, coût du vide, seuil | Opérationnelle | `pillars.test.ts` |
| Dépenses, carnet de bord, échéances, entretien | Opérationnelle | Même fichier, `test_a_driver_measures_contests_and_spends` |
| Rappel de chaque échéance, quatorze jours avant ou au kilométrage prévu | Opérationnelle | `pillars.test.ts`. Dans l'application, et par notification si elle est acceptée |
| Comparaison des plateformes, par heure et à coûts égaux | Opérationnelle | `pillars.test.ts`. Le chauffeur recopie son relevé : aucune plateforme n'ouvre ses données |
| Bornes libres et prix des carburants autour du chauffeur | API externe, reliée | Ville de Paris et ministère de l'Économie, sans clé : `adapters.test.ts`, `services.test.ts`. Bornes : Paris seulement |
| Conseil de position chiffré, puis jugé sur l'attente | Opérationnelle | `live.test.ts`. Les taux sont des hypothèses |
| Fins de spectacles à Paris, avec l'heure et la distance | API externe, reliée | « Que faire à Paris », sans clé : `adapters.test.ts`, `test_pillars.py`. L'affluence n'est pas publiée, le conseil n'en tient pas compte |
| Spectacles et trains dans le conseil de position | Simulation | Événements et affluences inventés |
| Achats groupés | Opérationnelle | L'intérêt des chauffeurs est compté |
| Offres de partenaires | Partielle | Aucun contrat signé : aucune offre n'est montrée hors de la simulation |

### Rewards

| Fonction | État | Preuve, ou ce qui manque |
|---|---|---|
| Points par course, raison par raison, client et chauffeur | Opérationnelle | `pillars.test.ts`, `test/server/live.test.ts` |
| Points de ponctualité et de vigilance, lus dans l'horaire de la course | Opérationnelle | `live.test.ts` |
| Missions, niveaux, défi, historique | Opérationnelle | `town.test.ts` |
| Échange contre un avantage payé par la cagnotte | Opérationnelle | Refusé si la cagnotte ne le couvre pas |
| Équilibre du programme, points en circulation et leur coût au pilotage | Opérationnelle | `pillars.test.ts`. Les parts d'usage sont des hypothèses |
| Avantages payés par un partenaire | Partielle | Fermés tant qu'aucun partenaire n'a signé |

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
| Récit de route | API externe, reliée | Wikipédia, sans clé |
| Lieu qui paie une partie du trajet | Partielle | Montré, déduit du prix et inscrit sur la course. La somme n'est pas encore facturée au commerce. Sur le site public, les lieux sont inventés |

## Carte vivante, côté chauffeur

| Fonction | État | Preuve, ou ce qui manque |
|---|---|---|
| Quatre situations séparées : connectés, cherchent, demandent, en route | Opérationnelle | `live.test.ts`. Les simples connectés sont comptés à partir de cinq par secteur |
| Isoler une situation sur la carte | Opérationnelle | `test_driver_sells_the_way_home` |
| Voir les demandes, les prendre, les passer, rendre une course | Opérationnelle | `live.test.ts`, `live.test.ts` du serveur |
| Gain réel : net, trajets à vide, effet sur l'heure, ce qui reste tout payé | Opérationnelle | Le coût au kilomètre vient des dépenses notées ; 18 centimes à défaut |
| Ouvrir son retour, avec remise et détour choisis | Opérationnelle | `live.test.ts` |
| Parkings du secteur | Partielle | Ouvre une recherche dans Plans. Aucune information sur les places libres |
| Être suivi pendant un guidage Waze, ou écran éteint | Partielle | iOS suspend une application web. À bord, le téléphone du passager prend le relais ; à l'approche, le suivi reprend au retour. Un suivi continu demanderait un composant natif et un compte Apple Developer |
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
| Bornes de recharge et prix des carburants | API externe, reliée | Belib' par la Ville de Paris, prix par le ministère de l'Économie. Lus sur demande, autour d'un point arrondi à cent mètres |
| Fins de spectacles | API externe, reliée | Agenda « Que faire à Paris », lu sur demande |
| Arrivées de trains | API externe, non reliée | Clé gratuite de la SNCF à demander par l'exploitant |
| Limitations de vitesse | API externe, non reliée | Valhalla, sur les données d'OpenStreetMap : adaptateur écrit, serveur à installer |
| Envoi automatique de SMS | API externe, non reliée | Prestataire à choisir, port `SmsPort` |

## « Mon activité »

Réservation à l'avance, agenda, clientèle, tarif, factures, dossier et pilotage viennent de la version 0.2. Ils restent opérationnels et n'ont pas changé. Les kilomètres de fidélité sont devenus des points, un pour un : voir l'[ADR 0015](adr/0015-des-kilometres-aux-points.md).

## Dessiné ou décrit, sans code

Cinq idées figurent dans les [maquettes](https://mobennaceur.github.io/Robert/maquettes.html) ou dans les documents de vision et n'ont pas encore de code : la commande vocale en conduite, l'alerte quand plusieurs retours s'ouvrent dans un quartier, le parking avec une borne libre, la descente choisie le long d'un retour, la comparaison de la journée avec la semaine précédente. Aucun écran de l'application ne les propose.

Les autres services du document d'innovations n'ont ni écran ni code.
