# Sécurité

## Signaler une faille

Utilisez l'onglet « Security » du dépôt GitHub, puis « Report a vulnerability ». Le signalement reste privé jusqu'à la correction ; un ticket ouvert dans « Issues » serait lisible par tous.

Le propriétaire du dépôt active ce formulaire une fois, dans Settings, puis « Code security », puis « Private vulnerability reporting ».

## Ce qui est protégé, et contre quoi

| Bien | Menace principale | Réponse |
|---|---|---|
| Déplacements et domiciles des clients | Lecture par un tiers ou un autre utilisateur | Chaque opération vérifie que la course appartient à celui qui la demande. Une course d'autrui répond « introuvable », sans confirmer qu'elle existe. |
| Numéros de téléphone | Collecte par un faux chauffeur ou un faux client | Partagés après l'accord du chauffeur, masqués le lendemain de la course |
| Position des chauffeurs | Suivi permanent | Partagée du départ à la fin de la course, visible du seul client concerné, puis effacée |
| Pièces d'identité et cartes professionnelles | Fuite de la base | Accès réservé à l'équipe, chaque consultation inscrite au journal, rangement dans une table à part |
| Factures et compte du chauffeur | Falsification, doublon | Émises par le serveur, figées, numérotées dans une transaction sérialisable |
| Comptes | Essais de mots de passe, vol de session | Limite par adresse réseau, empreintes scrypt, jetons stockés sous forme d'empreinte |

## Mesures en place

**Comptes.** Mot de passe de dix caractères au moins, dérivé par scrypt (N = 32 768) avec un sel par compte. Une adresse inconnue demande le même temps de calcul qu'une adresse connue : la réponse ne révèle pas qui est inscrit. Dix essais par quart d'heure et par adresse réseau. Changer de mot de passe déconnecte les autres appareils. Le jeton de session est aléatoire, sur plus de 200 bits, et la base n'en garde que l'empreinte SHA-256.

**Accès.** Chaque opération déclare le rôle qu'elle exige, dans le contrat commun. Le rôle de l'équipe se donne par une commande lancée sur le serveur, jamais depuis l'application.

**Données reçues.** Tout ce qui entre passe par un schéma : type, longueur, bornes, valeurs autorisées. Les requêtes SQL sont paramétrées. Le corps d'une requête est limité à 64 Ko, 2,3 Mo pour une pièce justificative.

**Navigateur.** La politique de sécurité interdit tout script et tout style qui ne viennent pas de l'application. Les textes saisis s'affichent comme du texte, ce que vérifie un essai avec du code malveillant. Le site ne se laisse pas inclure dans un autre.

**Liens.** Le lien de suivi d'une course contient un jeton de 26 caractères tirés au hasard. Il ouvre cette course et rien d'autre. Les liens échangés entre deux téléphones autonomes portent leurs données après le signe `#` : elles ne sont envoyées à aucun serveur.

**Notifications.** Chiffrées de bout en bout entre votre serveur et le téléphone. Le serveur n'accepte que les adresses des relais d'Apple, de Google, de Mozilla et de Microsoft, pour qu'une inscription piégée ne le fasse pas appeler une machine interne.

**Serveur.** Le conteneur tourne sans droits d'administration, sur un système de fichiers en lecture seule. La base n'est pas exposée au réseau. Caddy obtient et renouvelle le certificat HTTPS.

**Dépendances.** Six bibliothèques à l'exécution. Elles sont vérifiées à chaque modification (`npm audit`), mises à jour chaque semaine par Dependabot, et leur liste complète accompagne chaque version publiée. CodeQL analyse le code à chaque envoi, et une seule alerte fait échouer le contrôle.

## Secrets

Aucun secret n'est dans le dépôt. Sur le serveur, ils vivent dans le fichier `.env`, ignoré par Git. Sur GitHub, ils sont rangés dans « Secrets and variables », lus seulement par la publication TestFlight.

| Secret | Où | Renouvellement |
|---|---|---|
| Mot de passe de la base | `.env` | Au départ d'une personne qui y avait accès |
| Clés de notification | `.env` | Seulement en cas de fuite : les téléphones devront se réinscrire |
| Clé App Store Connect | Secrets GitHub | Une fois par an |

## Ce qui reste à faire avant une ouverture au public

Ces points n'empêchent pas un test avec dix chauffeurs qui se connaissent. Ils sont nécessaires avant d'accueillir des inconnus.

1. Un test d'intrusion par un tiers. Personne d'extérieur n'a encore relu ce code.
2. La vérification de l'adresse e-mail et du numéro de téléphone. Aujourd'hui, rien ne prouve qu'ils appartiennent à la personne.
3. Une procédure autonome de mot de passe oublié. Elle demande un service d'envoi d'e-mails, à choisir. En attendant, l'équipe donne un mot de passe provisoire avec `node server/cli.ts acces <e-mail>`.
4. Un second facteur pour les comptes de l'équipe.
5. Le chiffrement des photos de pièces avec une clé conservée hors de la base.
6. Une analyse d'impact relative à la protection des données. La CNIL la demande pour un suivi de position à grande échelle.

## En cas d'incident

1. Couper l'accès : `docker compose stop https`.
2. Copier le journal et la base avant toute correction : `docker compose logs robert > journal.txt`, puis une sauvegarde.
3. Fermer toutes les sessions si des jetons ont pu fuir : `docker compose exec base psql -U robert -c 'DELETE FROM session'`.
4. Changer les secrets concernés dans `.env`, corriger, redéployer.
5. Prévenir la CNIL dans les 72 heures si des données personnelles sont touchées, et les personnes concernées si le risque est élevé pour elles.
