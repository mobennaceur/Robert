# Vision

> Vision de la première version, conservée pour mémoire. Elle est remplacée par [VISION_ROBERT_V2.md](VISION_ROBERT_V2.md). La règle « le client garde son chauffeur » y demeure.

## Le problème

Un chauffeur VTC qui satisfait un passager ne le revoit presque jamais. La demande suivante part vers l'application, qui choisit un autre chauffeur. Les chauffeurs qui ont une clientèle privée la gèrent au téléphone et par messagerie, perdent une course dès qu'ils sont occupés, et refont chaque facture à la main.

Du côté du passager, réserver un trajet important reste incertain : prix variable, annulation tardive, inconnu au volant.

## La proposition

Le client garde son chauffeur, et ce chauffeur dispose toujours d'un confrère pour prendre le relais.

**Pour le client.** Il réserve son chauffeur habituel à un prix ferme, connu avant de confirmer. Si ce chauffeur est occupé, le confrère qu'il a désigné prend la course au même prix. Si personne n'est libre, l'équipe ROBERT cherche une solution avant le départ, taxi compris.

**Pour le chauffeur.** Sa clientèle lui reste attachée, même quand un autre la transporte. Il fixe ses prix, ses horaires et ses confrères. Il voit son revenu net avant de répondre, et un refus ne change rien aux demandes suivantes. Il exporte sa clientèle quand il veut.

**Pour une entreprise ou un hôtel.** Un interlocuteur, des chauffeurs identifiés, une facture par mois.

## Ce qui guide les choix

1. **L'intérêt du chauffeur passe avant la croissance.** Aucune fonction ne le pousse à rouler plus, ne le note, ni ne le classe.
2. **Une règle se lit et se vérifie.** Prix, prélèvements et attribution des courses sont expliqués à l'écran, au moment où ils s'appliquent.
3. **Une simulation porte son nom.** Les données fictives sont signalées sur chaque écran et exclues des mesures du test terrain.
4. **Chaque fournisseur se remplace.** Adresses, cartes, base de données et hébergement sont derrière des interfaces, avec des formats ouverts.
5. **Une fonction attend sa preuve.** Elle entre dans l'application quand un besoin constaté la justifie, et en sort si personne ne s'en sert.

## Périmètre

ROBERT ne traite pas la course immédiate. Une réservation se fait au moins deux heures avant le départ, sur des trajets où la ponctualité et la confiance comptent : gare, aéroport, hôpital, rendez-vous professionnel.

## Ce qui doit encore être démontré

Le projet repose sur une hypothèse : assez de chauffeurs ont une clientèle privée et accepteront de la confier à un outil commun. Le test terrain sert à le vérifier. Ses sept mesures sont affichées dans l'espace Pilotage et décrites dans [PRODUCT_REQUIREMENTS.md](PRODUCT_REQUIREMENTS.md#test-terrain).
