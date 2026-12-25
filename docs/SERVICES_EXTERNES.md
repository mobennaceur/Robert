# Services extérieurs

Chaque service passe par une interface écrite dans le noyau. Le remplacer demande d'écrire un seul fichier. Aucun service absent n'est imité : l'écran dit ce qui manque.

## Reliés, sans clé ni compte

| Besoin | Service | Interface, adaptateur | Données envoyées | Coût |
|---|---|---|---|---|
| Fond de carte | OpenFreeMap | `web/design/map` | Tuiles regardées | Gratuit |
| Adresses, itinéraires | Géoplateforme de l'IGN, puis Photon et OSRM | `Geo`, `core/adapters/geoplateforme.ts` | Texte cherché, point arrondi au kilomètre, départ et arrivée | Gratuit |
| Récit de route | Wikipédia | `Sights`, `core/adapters/wikipedia.ts` | Points du trajet | Gratuit |
| Bornes de recharge libres | Belib', Ville de Paris | `EnergyAround`, `core/adapters/energie.ts` | Point arrondi à 100 m, sur demande | Gratuit, licence ouverte |
| Prix des carburants | Ministère de l'Économie | Même fichier | Point arrondi à 100 m, sur demande | Gratuit, licence ouverte |
| Fins de spectacles | « Que faire à Paris », Ville de Paris | `core/adapters/sorties.ts` | Point arrondi à 100 m, sur demande | Gratuit, licence ouverte |

## Prêts, à relier par l'exploitant

| Besoin | Service | Interface, adaptateur | Pour l'activer | Coût |
|---|---|---|---|---|
| Limitations de vitesse | Valhalla, sur OpenStreetMap | `SpeedLimits`, `core/adapters/valhalla.ts` | `ROBERT_LIMITS_URL` | Logiciel et données libres ; une machine à prévoir |
| Notifications | Apple, Google, Mozilla | `server/push.ts` | Deux clés à créer | Gratuit |

**Limitations de vitesse.** Le serveur envoie le trajet *prévu* à Valhalla et reçoit la limitation de chaque rue. La trace du chauffeur n'y va jamais. Hors du trajet prévu, la limitation est inconnue et rien n'est jugé. Le serveur public de l'association FOSSGIS sert à notre vérification hebdomadaire, pas à un service.

| Autre choix | Pour | Contre |
|---|---|---|
| Valhalla installé chez soi | Aucun coût par appel, aucune trace dehors | Valeurs d'OpenStreetMap, incomplètes par endroits |
| TomTom, HERE, Google Roads | Couverture commerciale | Prix par appel, dépendance, trajet envoyé à un tiers |
| Aucun | Rien à installer | La vitesse sort de la note, ramenée sur les quatre autres mesures |

## Interface écrite, adaptateur à écrire avec le compte choisi

| Besoin | Interface | Ce qu'il faut | Coût | En attendant |
|---|---|---|---|---|
| SMS automatique à un proche | `SmsPort` | Un compte chez un prestataire, et sa clé | Quelques centimes par message, selon le contrat | La messagerie du téléphone, texte prêt |

## Étudiés, non branchés

| Besoin | Source | Ce qui manque |
|---|---|---|
| Affluence des spectacles | Aucune source publique trouvée | Les fins de spectacles s'affichent sans entrer dans le conseil de position |
| Arrivées de trains | API de la SNCF | Une clé gratuite, demandée par l'exploitant |
| Arrivées d'avions | Fournisseurs commerciaux | Un contrat |
| Paiement | Prestataire agréé | La société, puis un contrat |
| Vérification du téléphone et de l'e-mail | Prestataire d'envoi | Un compte et une clé |

## Secrets

Une clé se range dans le fichier `.env` du serveur, que Git ignore. Elle n'entre ni dans le dépôt, ni dans l'application, ni dans les journaux.

## Vérification

`test/live/services.test.ts` interroge les vrais services chaque mercredi, et à chaque changement d'un adaptateur. Un changement de forme se voit dans la semaine. Les essais courants utilisent des réponses enregistrées et ne dépendent d'aucun service.
