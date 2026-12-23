# Installer et essayer ROBERT sur un iPhone

Dix minutes, sans App Store et sans compte.

## Installer

1. Ouvrez **Safari** à l'adresse https://mobennaceur.github.io/Robert/. Un autre navigateur ouvre l'application, mais l'installation la plus fiable passe par Safari.
2. Touchez le bouton de partage, le carré avec une flèche vers le haut. Sur un iPhone récent, il se trouve derrière les trois points en bas de l'écran.
3. Faites défiler, puis touchez **Sur l'écran d'accueil**. Laissez « Ouvrir comme app web » activé et touchez **Ajouter**.

L'icône apparaît avec vos autres applications. ROBERT s'ouvre alors en plein écran et fonctionne sans réseau.

Sur Android, Chrome propose l'installation de lui-même, ou par le menu, « Ajouter à l'écran d'accueil ».

## Essayer seul, avec des données fictives

1. À l'accueil, touchez **Essai avec données fictives**. L'application crée deux clients, trois chauffeurs, une entreprise et leurs courses des dernières semaines.
2. Vous êtes Claire. Dans **Réserver**, touchez un trajet habituel, puis **Demander à Karim**.
3. Touchez le bandeau **Essai** en haut de l'écran et choisissez **Karim**. Dans **Demandes**, voyez le net annoncé, puis acceptez.
4. Revenez au bandeau. Sous « Courses en cours », touchez **Aller 20 min avant le départ**, puis **Le chauffeur part**.
5. Repassez à Claire et ouvrez le trajet : la voiture approche sur la carte.
6. Avec Karim, terminez la course. La facture est prête, les revenus sont à jour.

Tout ce qui est fictif porte la mention « Essai » et ne compte pas dans les mesures du test terrain. Pour repartir de zéro : bandeau **Essai**, puis **Tout effacer**.

## Essayer à deux téléphones, sans serveur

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
| Aucune notification | Elles demandent un serveur et une application installée. Compte, « Autoriser les notifications ». |
