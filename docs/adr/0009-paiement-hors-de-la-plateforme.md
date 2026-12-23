# ADR 0009 : aucun argent ne passe par ROBERT dans la première version

- Statut : accepté
- Date : 23 décembre 2026

## Contexte

Encaisser pour le compte de chauffeurs est une activité réglementée : elle demande un agrément, ou un prestataire agréé qui vérifie l'identité de chaque chauffeur. Cela prend des mois et suppose une société. Les chauffeurs, eux, encaissent déjà : terminal, espèces, virement, lien de paiement.

## Décision

Le client paie son chauffeur, à bord ou par le lien de paiement de celui-ci. L'entreprise paie sur facture. ROBERT calcule le prix, enregistre le mode de paiement, émet la facture au nom du chauffeur et tient le compte des prélèvements, présentés comme une simulation.

## Options écartées

Un prestataire comme Stripe Connect ou Mangopay dès la première version : il faut d'abord une société, puis des chauffeurs qui acceptent la vérification. Un encaissement direct par ROBERT : interdit sans agrément.

## Conséquences

L'application est utilisable sans contrat ni compte bancaire dédié. ROBERT ne gagne rien pendant le test, ce que l'application dit au chauffeur. Le remboursement d'une annulation se règle entre le client et le chauffeur.

## Condition de révision

La décision de poursuivre après le test terrain. Le paiement en ligne devient alors la première évolution, derrière une interface interne qui permet de changer de prestataire.
