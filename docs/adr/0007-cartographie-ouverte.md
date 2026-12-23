# ADR 0007 : cartes et itinéraires ouverts

- Statut : accepté
- Date : 23 décembre 2026

## Contexte

Chaque réservation demande une recherche d'adresse, un itinéraire et une carte. Chez les fournisseurs commerciaux, ces appels sont facturés à l'usage et leurs conditions limitent la conservation des résultats. Le cahier des charges demande d'éviter toute dépendance inutile.

## Décision

Géoplateforme de l'IGN pour les adresses et les itinéraires, OpenFreeMap pour le fond de carte, MapLibre pour l'affichage. Le guidage du chauffeur s'ouvre dans l'application de son choix : Plans, Google Maps ou Waze.

## Options écartées

Google Maps et Mapbox : qualité supérieure sur le trafic, coût variable et clé d'accès à protéger dans une application publique. Apple MapKit : absent d'Android. Héberger ses propres tuiles et son calcul d'itinéraire : possible plus tard sans changer l'application, prématuré pour dix chauffeurs.

## Conséquences

Aucun coût et aucune clé. La couverture se limite à la France, ce qui correspond à la première version. L'IGN ne tient pas compte du trafic : la durée est corrigée par des coefficients selon l'heure, qui sont des hypothèses à vérifier avec les courses réelles.

OpenFreeMap ne garantit pas sa disponibilité. Si le fond manque, le tracé du trajet reste affiché.

## Condition de révision

L'écart entre durée annoncée et durée réelle dépasse 20 % sur les courses du test, ou un service manque plus d'une heure par mois.
