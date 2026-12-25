# Sécurité

## Signaler une faille

Utilisez l'onglet « Security » du dépôt GitHub, puis « Report a vulnerability ». Le signalement reste privé jusqu'à la correction ; un ticket ouvert dans « Issues » serait lisible par tous.

Le propriétaire du dépôt active ce formulaire une fois, dans Settings, puis « Code security », puis « Private vulnerability reporting ».

## Ce qui est protégé, et contre quoi

| Bien | Menace principale | Réponse |
|---|---|---|
| Déplacements et domiciles des clients | Lecture par un tiers ou un autre utilisateur | Chaque opération vérifie que la course appartient à celui qui la demande. Une course d'autrui répond « introuvable », sans confirmer qu'elle existe. |
| Numéros de téléphone | Collecte par un faux chauffeur ou un faux client | Partagés après l'accord du chauffeur, masqués le lendemain de la course |
| Position des chauffeurs | Suivi permanent, repérage d'une adresse | Sur la carte publique : sans nom, avec 20 secondes de retard, cachée près des adresses d'une course. Position exacte pour le client de la course seulement. Jamais écrite |
| Position des clients | Repérage d'une personne | Un secteur de 900 mètres, et un nombre à partir de cinq connectés. Le point exact va au chauffeur qui a accepté |
| Conduite d'un chauffeur | Surveillance, usage par un tiers | Trace analysée puis effacée dans son téléphone ; seuls une synthèse et des événements arrondis à une dizaine de mètres en sortent |
| Alerte, inquiétude, dossier d'incident | Représailles, si l'autre personne les lit | Jamais envoyés à l'autre téléphone. Un essai cherche leurs mots dans tout ce que reçoit le chauffeur |
| Lien de suivi remis à un proche | Lien transféré ou intercepté | Secret de deux tirages aléatoires, limité à une course, coupé d'un geste, éteint trente minutes après l'arrivée |
| Dépenses et résultat d'un chauffeur | Lecture par la plateforme, qui fixe la commission | Aucune opération du pilotage ne les lit |
| Pièces d'identité et cartes professionnelles | Fuite de la base | Accès réservé à l'équipe, chaque consultation inscrite au journal, rangement dans une table à part |
| Factures et compte du chauffeur | Falsification, doublon | Émises par le serveur, figées, numérotées dans une transaction sérialisable |
| Comptes | Essais de mots de passe, vol de session | Limite par adresse réseau, empreintes scrypt, jetons stockés sous forme d'empreinte |

## Mesures en place

**Comptes.** Mot de passe de dix caractères au moins, dérivé par scrypt (N = 32 768) avec un sel par compte. Une adresse inconnue demande le même temps de calcul qu'une adresse connue : la réponse ne révèle pas qui est inscrit. Dix essais par quart d'heure et par adresse réseau. Changer de mot de passe déconnecte les autres appareils. Le jeton de session est aléatoire, sur plus de 200 bits, et la base n'en garde que l'empreinte SHA-256.

**Accès.** Chaque opération déclare le rôle qu'elle exige, dans le contrat commun. Le rôle de l'équipe se donne par une commande lancée sur le serveur, jamais depuis l'application.

**Données reçues.** Tout ce qui entre passe par un schéma : type, longueur, bornes, valeurs autorisées. Les requêtes SQL sont paramétrées. Le corps d'une requête est limité à 64 Ko, 2,3 Mo pour une pièce justificative.

**Navigateur.** La politique de sécurité interdit tout script et tout style qui ne viennent pas de l'application. Les textes saisis s'affichent comme du texte, ce que vérifie un essai avec du code malveillant. Le site ne se laisse pas inclure dans un autre.

**Piliers par le lien de la carte.** La carte appelle les opérations des piliers par sa connexion WebSocket. Une liste fermée dit lesquelles : comptes, réservation et pilotage restent sur l'API HTTP. La session est relue à chaque appel, donc un compte fermé perd l'accès tout de suite. Les pièces jointes passent par l'API, avec leurs propres limites.

**Temps réel.** La connexion WebSocket vérifie la session du compte et l'origine de la page. Le nom, la voiture et les droits viennent de la base ; un téléphone ne peut pas les déclarer. Le prix est calculé par le serveur. Une connexion envoie au plus 30 messages par 10 secondes, de 4 Ko chacun ; au-delà elle ferme. Un essai envoie du bruit, des messages énormes et des rafales à chaque modification.

**Salon d'essai.** Les messages entre téléphones sont chiffrés de bout en bout, ECDH P-256 puis AES-GCM. Le relais public voit l'adresse réseau des téléphones, l'heure et la taille des messages, jamais leur contenu. Une invitation donne accès au salon : elle s'envoie aux personnes attendues, et le salon disparaît quand l'organisateur ferme sa page. L'identité des invités n'est pas vérifiée.

**Services appelés par le téléphone.** La recherche d'adresse envoie le texte saisi et un point arrondi au kilomètre à l'IGN, puis à Photon si l'IGN tarde. Trouver l'adresse d'une position et calculer un trajet demandent des points précis. Le récit de route demande à Wikipédia les lieux proches du trajet. Les bornes, les prix des carburants et les fins de spectacles se lisent quand le chauffeur le demande, autour d'un point arrondi à cent mètres. Aucun nom, compte ou numéro n'y est joint.

**Liens.** Le lien de suivi d'une course contient un jeton de 26 caractères tirés au hasard. Il ouvre cette course et rien d'autre. Sans serveur, le suivi d'un proche passe par un relais public : chaque envoi est chiffré en AES-256-GCM, avec une clé qui reste dans la partie du lien que le navigateur ne transmet pas. Détail et menaces : [SAFETY_ARCHITECTURE.md](SAFETY_ARCHITECTURE.md). Les liens échangés entre deux téléphones autonomes portent leurs données après le signe `#` : elles ne sont envoyées à aucun serveur.

**Notifications.** Chiffrées de bout en bout entre votre serveur et le téléphone. Le serveur n'accepte que les adresses des relais d'Apple, de Google, de Mozilla et de Microsoft, pour qu'une inscription piégée ne le fasse pas appeler une machine interne.

**Serveur.** Le conteneur tourne sans droits d'administration, sur un système de fichiers en lecture seule. La base n'est pas exposée au réseau. Caddy obtient et renouvelle le certificat HTTPS.

**Dépendances.** Sept bibliothèques à l'exécution. Elles sont vérifiées à chaque modification (`npm audit`), mises à jour chaque semaine par Dependabot, et leur liste complète accompagne chaque version publiée. CodeQL analyse le code à chaque envoi, et une seule alerte fait échouer le contrôle.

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
6. Une analyse d'impact relative à la protection des données. La CNIL la demande pour un suivi de position à grande échelle. La mesure de la conduite et les dossiers d'incident en font partie.
7. Une astreinte pour les alertes et les dossiers graves, avec une procédure relue par un avocat.

## En cas d'incident

1. Couper l'accès : `docker compose stop https`.
2. Copier le journal et la base avant toute correction : `docker compose logs robert > journal.txt`, puis une sauvegarde.
3. Fermer toutes les sessions si des jetons ont pu fuir : `docker compose exec base psql -U robert -c 'DELETE FROM session'`.
4. Changer les secrets concernés dans `.env`, corriger, redéployer.
5. Prévenir la CNIL dans les 72 heures si des données personnelles sont touchées, et les personnes concernées si le risque est élevé pour elles.
