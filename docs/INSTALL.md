# Installer et essayer ROBERT sur un iPhone

Dix minutes, sans App Store et sans compte.

## Installer

1. Ouvrez **Safari** à l'adresse https://mobennaceur.github.io/Robert/. Un autre navigateur ouvre l'application, mais l'installation la plus fiable passe par Safari.
2. Touchez le bouton de partage, le carré avec une flèche vers le haut. Sur un iPhone récent, il se trouve derrière les trois points en bas de l'écran.
3. Faites défiler, puis touchez **Sur l'écran d'accueil**. Laissez « Ouvrir comme app web » activé et touchez **Ajouter**.

L'icône apparaît avec vos autres applications. ROBERT s'ouvre alors en plein écran et fonctionne sans réseau.

Sur Android, Chrome propose l'installation de lui-même, ou par le menu, « Ajouter à l'écran d'accueil ».

## Voir la carte vivre, seul

La carte s'ouvre sur une ville de simulation, signalée par l'étiquette rayée **Simulation**. Quarante-deux chauffeurs et cent cinquante clients virtuels y roulent dans les vraies rues de Paris.

1. Touchez **Où allez-vous ?**, tapez une destination dans Paris et choisissez une voiture. Suivez-la jusqu'à la porte.
2. Touchez **Simulation**, puis **Nadia, chauffeuse**. Mettez-vous en ligne, ouvrez votre retour et prenez une demande.
3. Dans le même écran, comparez ce que voit un client avant de réserver : des directions, des voitures en différé, ou leur position exacte.

Les trajets passent plus vite qu'en vrai. Le temps reprend son cours normal dès qu'une décision vous attend.

## Essayer les cinq piliers, en dix minutes

Chaque étape se valide toute seule, quand le fait a vraiment eu lieu dans la simulation.

**Côté client.** Sous « Où allez-vous ? », touchez **Essayer Green, Safe et Rewards, pas à pas**.

| Étape | Ce que vous faites | Ce que vous devez voir |
|---|---|---|
| Trajet électrique | Lancer le trajet, trier par « Plus propre », choisir une voiture à éclair | Les émissions prévues de chaque voiture, rangées de la plus propre à la moins propre |
| Calcul des émissions | À l'arrivée, « Voir le calcul » | Kilomètres, consommation, facteur, échappement et production séparés |
| Points | Onglet Rewards | Une ligne par course, avec ses raisons |
| Partage | À bord, onglet Safe, partager avec Sofia, une proche fictive, ou envoyer le lien à un second téléphone | La page du proche suit la voiture |
| Alerte | À bord, « Un arrêt long », puis « Ça ne va pas » | Une question d'abord, puis l'aide. Dans la simulation, aucun numéro de secours n'est composé |

À bord, essayez aussi « Un détour » et « Le téléphone du chauffeur s'éteint ».

**Côté chauffeur.** Touchez **Simulation**, puis **Nadia, chauffeuse**, puis **Essayer Score, Life et Rewards, pas à pas**.

| Étape | Ce que vous faites | Ce que vous devez voir |
|---|---|---|
| Score de conduite | Se mettre en ligne, prendre une demande, rouler jusqu'à l'arrivée | La note de ce trajet, puis la note générale qui bouge |
| Avantages | Onglet Rewards, échanger des points | 4 € ajoutés aux revenus, puis l'attente d'une semaine |
| Ce qu'il reste | Onglet Life, noter une dépense ou un relevé d'une autre plateforme | Le revenu par heure change aussitôt |

**Côté entreprise.** Dans « Mon activité », avec les données fictives : bandeau **Essai**, puis **Hôtel des Rives**, onglet **Bilan**.

## Essayer à plusieurs téléphones, sans serveur

1. Sur un téléphone, touchez **Simulation**, puis **Essayer avec de vrais téléphones**. Donnez votre prénom, choisissez client ou chauffeur, puis **Ouvrir un salon**.
2. Les autres photographient le code affiché, ou ouvrent le lien que vous envoyez. Chacun donne son prénom et son rôle.
3. Autorisez la localisation. Un chauffeur en ligne apparaît sur la carte des clients après 20 secondes, à sa place réelle.

Gardez la page ouverte sur le premier téléphone : c'est lui qui fait tourner la ville. Il faut au moins un client et un chauffeur, à moins de quinze minutes l'un de l'autre.

## Essayer « Mon activité », avec des données fictives

La réservation à l'avance, l'agenda et les factures vivent sur une autre page. Touchez votre initiale en haut à droite, puis **Réserver pour un autre jour**.

1. À l'accueil, touchez **Essai avec données fictives**. L'application crée deux clients, trois chauffeurs, une entreprise et leurs courses des dernières semaines.
2. Vous êtes Claire. Dans **Réserver**, touchez un trajet habituel, puis **Demander à Karim**.
3. Touchez le bandeau **Essai** en haut de l'écran et choisissez **Karim**. Dans **Demandes**, voyez le net annoncé, puis acceptez.
4. Revenez au bandeau. Sous « Courses en cours », touchez **Aller 20 min avant le départ**, puis **Le chauffeur part**.
5. Repassez à Claire et ouvrez le trajet : la voiture approche sur la carte.
6. Avec Karim, terminez la course. La facture est prête, les revenus sont à jour.

Tout ce qui est fictif porte la mention « Essai » et ne compte pas dans les mesures du test terrain. Pour repartir de zéro : bandeau **Essai**, puis **Tout effacer**.

## Réserver à deux téléphones par messages, sans serveur

Le chauffeur, d'abord :

1. **Je conduis**, puis nom et téléphone. Remplissez l'entreprise et le véhicule.
2. Touchez **Passer cette étape pour essayer** pour accepter le dossier sans pièces.
3. Dans **Compte**, **Ma page et mon code**, touchez **Envoyer mon lien** et choisissez WhatsApp ou SMS.

Le client, sur l'autre téléphone :

4. Ouvrez le lien reçu, choisissez le trajet et l'heure, laissez un nom et un numéro, puis **Envoyer ma demande**.
5. Envoyez le message proposé. Le chauffeur l'ouvre, accepte et renvoie sa réponse de la même façon.

Un lien reçu s'ouvre dans Safari, qui ne partage pas ses données avec l'application installée. Copiez-le alors, ouvrez ROBERT et touchez **Coller le lien reçu**.

## Relier les téléphones en direct

Avec un serveur, les demandes arrivent sans message et le client suit la voiture. L'installation du serveur est décrite dans [DEPLOYMENT.md](DEPLOYMENT.md#2-un-serveur). Les téléphones ouvrent alors l'adresse du serveur à la place de celle de GitHub, et s'installent de la même façon.

## Garder ses données

En mode autonome, tout est dans le téléphone, et nulle part ailleurs. Supprimer l'icône efface les données. Dans **Compte**, **Sauvegarder ce téléphone** crée un fichier à ranger dans iCloud ou à s'envoyer. **Reprendre une sauvegarde**, à l'accueil, le relit sur un autre téléphone.

## En cas de difficulté

| Ce que vous voyez | Ce qu'il faut faire |
|---|---|
| Une page « 404 » de GitHub | La publication n'est pas encore activée : [une minute de réglage](DEPLOYMENT.md#1-lapplication-sur-github-pages) |
| « Sur l'écran d'accueil » n'apparaît pas | Vous êtes dans un navigateur ouvert par une autre application. Touchez « Ouvrir dans Safari ». |
| « Ma position » ne répond pas | Réglages, Confidentialité, Service de localisation, Sites Safari : « Lorsque l'app est active » |
| La carte reste vide avec un tracé | Le fond de carte n'a pas pu se charger. Il revient avec le réseau. |
| « Aucun relais ne répond » dans un salon | Le réseau Wi-Fi bloque ces connexions. Passez en 4G ou en 5G. |
| Aucune notification | Elles demandent un serveur et une application installée. Compte, « Autoriser les notifications ». |
