# ADR 0008 : attribuer les courses par des règles publiées

- Statut : accepté
- Date : 23 décembre 2026

## Contexte

Les chauffeurs reprochent aux plateformes une attribution qu'ils ne comprennent pas. Le droit français leur reconnaît un droit à l'information sur la course avant de l'accepter et la liberté de la refuser. La directive européenne 2024/2831 sur le travail de plateforme encadre les décisions prises par des systèmes automatisés.

## Décision

Un ordre fixe, affiché dans l'application :

1. le chauffeur choisi par le client ;
2. ses confrères, dans l'ordre qu'il a fixé ;
3. le réseau, par tranche de 3 km autour du départ, et à distance comparable le chauffeur qui attend depuis le plus longtemps ;
4. l'équipe ROBERT, si personne n'a répondu.

Le chauffeur voit le motif de la demande, le trajet et son revenu net avant de répondre. Un refus n'a aucune conséquence sur les demandes suivantes.

## Options écartées

Un score calculé, qui mélangerait note, taux d'acceptation et ancienneté : il pousserait à accepter et serait difficile à expliquer. La première réponse l'emporte : elle récompense celui qui regarde son téléphone en conduisant.

## Conséquences

La règle tient en trente lignes, dans `core/domain/dispatch.ts`, et chacune est essayée. Une demande avance d'un chauffeur à la fois, donc plus lentement qu'un envoi à tous ; le préavis de deux heures le permet. Il n'existe pas de note du chauffeur. Une plainte est traitée par une personne.

## Condition de révision

Plus d'une demande sur dix arrive à l'équipe alors que des chauffeurs étaient libres.
