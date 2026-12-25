# Architecture de la sécurité des personnes

Comment Safe fonctionne, ce qu'il garde, et contre quoi il protège. Les règles visibles sont dans [ROBERT_SAFE.md](ROBERT_SAFE.md). La sécurité informatique du service est dans [SECURITY.md](SECURITY.md).

## Où tourne quoi

| Étape | Lieu | Code |
|---|---|---|
| Position | Téléphone du chauffeur, puis du passager à bord | `web/live/state/gps.ts` |
| Comparaison au trajet prévu | Hôte du temps réel : serveur, téléphone de l'organisateur d'un salon, ou simulation | `core/live/escort.ts`, `core/safe/watch.ts` |
| Question, réponse, rappel | Même hôte, en mémoire | `core/live/world.ts` |
| Alerte et incident | Base du service | `core/api/operations/safe.ts` |
| Lien de suivi | Serveur, ou relais chiffré sans serveur | `core/safe/share.ts`, `core/safe/beacon.ts` |
| Page du proche | Navigateur du proche, sans compte | `web/live/near/` |

Une position n'est jamais écrite en base pendant une course ordinaire. Seule une alerte lancée par une personne enregistre la sienne.

## Ordre des événements

1. L'hôte reçoit une position. Il met à jour l'écart, la distance ajoutée et la progression.
2. La veille signale au plus une situation à la fois.
3. Une alerte lancée est enregistrée avant toute autre écriture en attente (`server/live.ts`).
4. Le lien de suivi lit la course en mémoire. Une alerte y apparaît au prochain envoi, trois secondes au plus.
5. Le proche répond « j'ai vu ». La personne le lit, et l'heure rejoint le dossier de l'alerte.

## Lien de suivi

**Avec un serveur.** Jeton de deux tirages aléatoires, révocable, limité à la course, au plus cinq par course. `safe.watch` ne rend que la vue du proche. La page est livrée par le serveur qui tient le partage, et le lien ne porte jamais l'adresse d'un autre : un lien forgé ne peut pas la faire parler à un serveur choisi par un tiers.

**Sans serveur**, pour les essais. Le téléphone chiffre chaque envoi en AES-256-GCM avec une clé tirée au hasard. La clé voyage dans la partie du lien après `#`, que le navigateur ne transmet à aucun serveur. Le relais voit passer des octets et un nom de salon aléatoire. Un message rejoué ou envoyé dans le mauvais sens est ignoré : le sens et un numéro croissant sont chiffrés avec le contenu.

La politique de sécurité de la page du proche ne la laisse joindre que son propre site, le fond de carte et un relais.

Dans les deux cas, **le lien vaut autorisation** : qui le possède voit la course. L'application le dit et permet de le couper.

## Cloisonnement entre les deux personnes à bord

| Information | Passager | Chauffeur | Proche |
|---|---|---|---|
| Question posée | Sa version | Sa version, neutre | Oui, si elle reste sans réponse |
| « Ça ne va pas » | Oui | **Jamais** | Oui |
| Alerte | La sienne | La sienne | Oui |
| Réponse du chauffeur | Oui | Oui | Oui |
| Auteur d'un signalement | | **Jamais** | |

Un essai vérifie que l'état du chauffeur ne contient ni l'inquiétude, ni l'alerte du passager (`test/core/live.test.ts`).

## Menaces et réponses

| Menace | Réponse | Reste |
|---|---|---|
| Alerte déclenchée par erreur | Appui long, motif « erreur » à la levée | |
| Personne contrainte d'arrêter l'alerte | Code sous contrainte | La personne doit l'avoir choisi avant |
| Chauffeur qui coupe son téléphone | Le téléphone du passager prend le relais après quinze secondes ; si les deux se taisent, question après deux minutes | Écran du passager éteint |
| Lien intercepté | Révocation, durée courte, données réduites | Un lien transféré donne accès |
| Faux signalement | Étude humaine, les deux parties entendues | |
| Client qui harcèle par ses demandes | Mise à l'écart, limite de demandes par compte | |
| Usage du suivi pour surveiller quelqu'un | Seule la personne à bord crée le lien, et elle voit qui l'a ouvert | Contrainte exercée hors de l'application |
| Relais public malveillant | Contenu chiffré et authentifié | Il peut couper le service |

## Données personnelles

| Donnée | Lieu | Durée |
|---|---|---|
| Proches et leurs numéros, code d'arrêt | Téléphone de la personne | Jusqu'à suppression |
| Partage | Base | Trente minutes après l'arrivée pour l'accès |
| Alerte et sa position | Base | Avec le dossier |
| Pièces d'un incident | Base | Un an après la clôture |
| Dossier, sans pièce | Base | Trois ans après la clôture |

L'effacement est automatique (`tidySafety`). Les données de santé qu'une personne écrit dans un dossier demandent une analyse d'impact avant l'ouverture du service : voir [COMPLIANCE.md](COMPLIANCE.md).

## Avant d'ouvrir le service

1. Une astreinte humaine, avec ses horaires affichés dans l'application.
2. Une procédure écrite par catégorie, relue par un avocat.
3. Un contact établi avec les forces de l'ordre pour les réquisitions.
4. L'analyse d'impact sur la protection des données.
5. Un réglage des seuils sur au moins deux cents courses réelles, avec le taux de fausses questions.
