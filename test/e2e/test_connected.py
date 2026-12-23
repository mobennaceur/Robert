"""Mode connecté : plusieurs téléphones, un vrai serveur et une vraie base PostgreSQL."""
import datetime
import re
import unittest

from harness import DATABASE, Case, Server, expect

SECRET = 'un-long-secret'
NEXT_YEAR = str(datetime.date.today().replace(day=1) + datetime.timedelta(days=700))


@unittest.skipUnless(DATABASE, 'TEST_DATABASE_URL absente')
class Connected(Case):
    def setUp(self):
        self.server = Server()
        self.addCleanup(self.server.close)

    def sign_up(self, role, first, email):
        p = self.phone(self.server.base).open(f'inscription/{role}')
        p.fill('Prénom', first).fill('Nom', 'Essai').fill('Téléphone', '06 12 34 5' + str(len(first)) + ' 78').fill('Adresse e-mail', email).fill('Mot de passe', SECRET)
        p.tap('Créer mon espace chauffeur' if role == 'chauffeur' else 'Continuer')
        return p

    def verified_driver(self):
        d = self.sign_up('chauffeur', 'Karim', 'karim@exemple.fr').at('dossier')
        d.tap('Entreprise')
        d.fill('Nom de l’entreprise', 'Karim Transport').fill('SIREN', '732829320').fill('Carte professionnelle VTC', '075 123').fill('Numéro au registre des VTC', 'EVTC075').fill('Adresse de l’entreprise', '10 rue de Bercy, 75012 Paris')
        d.tap('Enregistrer').see('SIREN 732829320')
        d.tap('Véhicule').fill('Marque', 'Kia').fill('Modèle', 'EV6').fill('Couleur', 'Grise').fill('Plaque', 'AB-123-CD').tap('Enregistrer').see('Kia EV6')
        todo = d.page.locator('.pas', has_text='À fournir')
        while todo.count():
            before = todo.count()
            title = todo.first.locator('.fort').inner_text()
            todo.first.click()
            sheet = d.sheet(title)
            for label, value in (('Numéro', 'A-1'), ('Fin de validité', NEXT_YEAR)):
                if sheet.get_by_label(label, exact=True).count():
                    sheet.get_by_label(label, exact=True).fill(value)
            d.tap('Enregistrer la pièce')
            expect(todo).to_have_count(before - 1)
        d.tap('Transmettre mon dossier').see('Dossier transmis')
        # Horaires ouverts en continu : l'essai doit réussir quelle que soit l'heure.
        self.api(d, 'PUT', '/v1/driver/schedule', {'weekly': [[[0, 1440]]] * 7, 'exceptions': {}})

        team = self.sign_up('client', 'Olivia', 'olivia@exemple.fr').at('reserver')
        self.assertIn('operator', self.server.cli('equipe', 'ajouter', 'olivia@exemple.fr'))
        team.page.reload()
        team.go('compte').tap('Pilotage').at('pilotage').see('Dossiers à vérifier').tap('Karim').at('pilotage/chauffeur/').see('Pièces')
        accept = team.page.get_by_role('button', name=re.compile('^Accepter$')).and_(team.page.locator(':enabled'))
        accept.first.wait_for()
        while accept.count():
            before = accept.count()
            accept.first.click()
            expect(accept).to_have_count(before - 1)
        # Le chauffeur l'apprend sans toucher à son téléphone.
        d.see('Dossier accepté')
        return d, team

    @staticmethod
    def api(phone, method, path, body):
        status = phone.page.evaluate("""async ([method, path, body]) => {
          const token = localStorage.getItem('robert.token') ?? localStorage.getItem('token');
          return (await fetch(path, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` } })).status;
        }""", [method, path, body])
        assert status == 200, f'{method} {path} : {status}'

    def test_whole_ride_seen_from_both_sides(self):
        d, _ = self.verified_driver()
        d.go('ma-page').tap('Envoyer mon lien')
        page = d.shared()['url']
        self.assertRegex(page, r'#/c/karim-e-\w{4}$')

        # Un passager réserve depuis la page du chauffeur, sans compte.
        c = self.phone(self.server.base).open()
        c.page.goto(page)
        c.see('Réserver avec Karim').see('Pièces professionnelles vérifiées')
        c.pick('Départ', 'gare', 'Gare de Lyon').pick('Arrivée', 'défense', 'Parvis de La Défense').tap('Quand').tap('Partir').see('Prix ferme')
        c.fill('Prénom', 'Claire').fill('Nom', 'Martin').fill('Téléphone', '0698765432').tap('Envoyer ma demande').at('suivi/').see('Demande envoyée à Karim')

        d.go('demandes').see('Votre client').tap('Accepter')
        c.see('Karim vient vous chercher').see('AB-123-CD')
        d.go('agenda')
        d.page.locator('a[href^="#/course/"]').first.click()
        d.at('course/').tap('Je pars chercher le client')
        c.see(re.compile('Karim (arrive dans|est en route)'))
        d.tap('Je suis arrivé')
        c.see('Karim vous attend')
        d.tap('Le client est à bord')
        c.see('En route vers Parvis de La Défense')
        d.tap('Terminer la course').confirm('Terminer la course')
        c.see('Course terminée')
        c.tap('Facture').see('F' + str(datetime.date.today().year))
        d.see('Course terminée').tap('Facture').see('Karim Transport')

        # Le passager crée ensuite son compte : sa course l'y attend, avec son chauffeur attitré.
        self.assertEqual(d.errors + c.errors, [])

    def test_account_with_favourite_driver_then_sign_out(self):
        d, _ = self.verified_driver()
        d.go('ma-page').tap('Copier')
        slug = re.search(r'karim-e-\w{4}', d.page.locator('main').inner_text())[0]
        c = self.phone(self.server.base).open(f'c/{slug}').see('Réserver avec Karim')
        c.go('inscription/client').fill('Prénom', 'Claire').fill('Nom', 'Martin').fill('Téléphone', '0698765432').fill('Adresse e-mail', 'claire@exemple.fr').fill('Mot de passe', 'court').tap('Continuer')
        c.see(re.compile('10 caractères'))
        c.fill('Mot de passe', SECRET).tap('Continuer').at('reserver').see('Votre chauffeur attitré')
        c.pick('Départ', 'gare', 'Gare de Lyon').pick('Arrivée', 'orly', "Aéroport d'Orly").tap('Quand').tap('Partir').see('Prix ferme')
        c.tap('Demander à Karim').at('trajet/').see('Demande envoyée à Karim')
        c.go('trajets')
        expect(c.page.locator('a.course')).to_have_count(1)

        c.go('compte').tap('Se déconnecter').see('J’ai déjà un compte')
        c.go('trajets').see('J’ai déjà un compte')
        c.tap('J’ai déjà un compte').fill('Adresse e-mail', 'claire@exemple.fr').fill('Mot de passe', 'un-autre-secret').tap('Se connecter').see(re.compile('incorrect', re.I))
        c.fill('Mot de passe', SECRET).tap('Se connecter').at('reserver').go('trajets')
        expect(c.page.locator('a.course')).to_have_count(1)

    def test_server_down_then_back(self):
        c = self.sign_up('client', 'Claire', 'claire@exemple.fr').at('reserver').see('Où allons-nous, Claire')
        # L'application est gardée dans le téléphone : elle s'ouvre même quand le serveur est arrêté.
        c.page.evaluate('navigator.serviceWorker.ready.then(() => 0)')
        self.server.stop()
        c.tap('Départ')
        c.page.get_by_role('searchbox').fill('gare de')
        c.see('Le serveur ne répond pas')
        c.page.reload()
        c.see('ROBERT ne répond pas')
        self.server.start()
        # Elle se rétablit seule, et la session a survécu au redémarrage.
        c.see('Où allons-nous, Claire', timeout=12_000)
