"""Deux téléphones autonomes, aucun serveur : la réservation voyage par liens, comme par SMS."""
from harness import Case


class Links(Case):
    def driver(self):
        d = self.phone().open('inscription/chauffeur')
        d.fill('Prénom', 'Karim').fill('Nom', 'Benali').fill('Téléphone', '06 12 34 56 78').tap('Créer mon espace chauffeur')
        d.at('dossier').see('Votre dossier')
        d.tap('Entreprise')
        d.fill('Nom de l’entreprise', 'Karim Transport').fill('SIREN', '732829320').fill('Carte professionnelle VTC', '075 123').fill('Numéro au registre des VTC', 'EVTC075').fill('Adresse de l’entreprise', '10 rue de Bercy, 75012 Paris')
        d.tap('Enregistrer').see('SIREN 732829320')
        d.tap('Véhicule').fill('Marque', 'Kia').fill('Modèle', 'EV6').fill('Couleur', 'Grise').fill('Plaque', 'ab-123-cd').tap('Enregistrer').see('Kia EV6')
        d.tap('Passer cette étape pour essayer').see('Dossier accepté')
        return d

    def test_booking_by_message(self):
        d = self.driver()
        d.go('ma-page').tap('Envoyer mon lien')
        card = d.shared()['url']
        self.assertLess(len(card), 260, 'le code reste lisible par un appareil photo')

        c = self.phone().open()
        c.page.goto(card)
        c.see('Réserver avec Karim')
        c.pick('Départ', 'gare', 'Gare de Lyon').pick('Arrivée', 'défense', 'Parvis de La Défense')
        c.tap('Quand')
        # Le lendemain à 10 h, dans les horaires proposés par défaut.
        c.page.locator('.jour').nth(self.workday()).click()
        c.fill('Heure', '10:00').tap('Partir')
        c.see('Prix ferme')
        c.fill('Prénom', 'Claire').fill('Nom', 'Martin').fill('Téléphone', '0698765432')
        c.tap('Envoyer ma demande').at('trajet/').see('Votre demande à Karim')
        c.tap('Autre')
        request = c.shared()
        self.assertIn('Gare de Lyon', request['text'])

        d.page.goto(request['url'])
        d.at('demandes').see('Votre client').see('Gare de Lyon')
        d.tap('Accepter').at('course/').tap('Autre')
        answer = d.shared()['url']

        c.page.goto(answer)
        c.at('trajet/').see('Karim vient vous chercher').see('AB-123-CD')
        # Rejouer le même lien ne change rien.
        c.page.goto(answer)
        c.at('trajet/').see('Karim vient vous chercher')

    def test_refusal_and_wrong_phone(self):
        d = self.driver()
        d.go('ma-page').tap('Envoyer mon lien')
        card = d.shared()['url']
        c = self.phone().open()
        c.page.goto(card)
        c.pick('Départ', 'gare', 'Gare de Lyon').pick('Arrivée', 'orly', "Aéroport d'Orly").tap('Quand')
        c.page.locator('.jour').nth(self.workday()).click()
        c.fill('Heure', '15:00').tap('Partir').see('Prix ferme')
        c.fill('Prénom', 'Paul').fill('Nom', 'Durand').fill('Téléphone', '0698765433').tap('Envoyer ma demande').at('trajet/').tap('Autre')
        request = c.shared()['url']

        # Un troisième téléphone ne peut rien faire de cette demande.
        other = self.phone().open()
        other.page.goto(request)
        other.see('Ouvrez-le dans l’application')
        other.page.goto(request[:-30])
        other.see('Lien non reconnu')

        d.page.goto(request)
        d.at('demandes').tap('Refuser').confirm('Refuser')
        d.at('course/').tap('Autre')
        c.page.goto(d.shared()['url'])
        c.at('trajet/').see('Karim n’est pas disponible')

    @staticmethod
    def workday():
        """Indice du prochain jour ouvré dans la rangée de jours, à partir de demain."""
        import datetime
        from zoneinfo import ZoneInfo
        today = datetime.datetime.now(ZoneInfo('Europe/Paris')).date()
        return next(i for i in range(1, 8) if (today + datetime.timedelta(i)).weekday() < 5)
