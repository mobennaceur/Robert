"""Mode autonome : l'application seule, sans serveur, avec le banc d'essai."""
import json
import unittest
from datetime import datetime
from zoneinfo import ZoneInfo

from harness import BROWSER, Case, expect, route_seen


class Local(Case):
    def demo(self, hour=None):
        p = self.phone()
        if hour is not None:
            # L'heure du téléphone est fixée : à l'aube, le trajet proposé à 8 heures est déjà assez proche pour partir.
            p.context.clock.install(time=datetime.now(ZoneInfo('Europe/Paris')).replace(hour=hour, minute=0, second=0, microsecond=0))
        p.open()
        p.tap('Essai avec données fictives')
        return p.at('trajets', timeout=40_000).see('données fictives')

    @staticmethod
    def role(p, name):
        p.go('essai')
        p.page.locator('button.ligne', has_text=name).first.click()
        p.page.wait_for_timeout(300)
        return p

    def test_first_opening_is_empty_and_private(self):
        p = self.phone().open()
        p.see('Je voyage').see('Je conduis').see('Essai avec données fictives')
        p.tap('Je voyage').at('inscription/client').see('Aucun serveur ne les reçoit')
        p.fill('Prénom', 'Claire').fill('Nom', 'Martin').fill('Téléphone', '12').tap('Continuer')
        expect(p.page.locator('[aria-invalid=true]')).to_have_count(1)
        p.fill('Téléphone', '06 98 76 54 32').tap('Continuer').at('reserver').see('Où allons-nous, Claire')
        self.assertEqual(p.requests, [], 'aucun service extérieur n’est appelé avant une recherche d’adresse')
        # Le compte est toujours là après une fermeture.
        p.page.reload()
        p.at('reserver').see('Où allons-nous, Claire')

    def test_ride_from_request_to_invoice(self):
        p = self.demo(hour=10)
        p.go('reserver')
        p.page.locator('.habitude').first.click()
        p.see('Prix ferme')
        p.page.wait_for_timeout(900)
        # Le bouton est visible en entier, au-dessus de la barre d'onglets, sans que la personne ait à le chercher.
        ask, bar = p.button('Demander à').bounding_box(), p.page.locator('.onglets').bounding_box()
        self.assertLessEqual(ask['y'] + ask['height'], bar['y'])
        p.tap('Demander à').at('trajet/').see('Demande envoyée à')
        ride = p.page.url.split('/')[-1]
        self.role(p, 'Karim').go('demandes').see('Votre client').tap('nets pour vous').see('Frais techniques').tap('Fermer')
        p.go(f'course/{ride}').tap('Répondre à la demande').at('demandes')
        mine = p.page.locator('.demande', has_text='Vincennes')
        mine.get_by_role('button', name='Accepter').click()
        expect(mine).to_have_count(0)

        # Trop tôt pour partir : l'application donne l'heure. Vingt minutes avant, le départ devient possible.
        p.go(f'course/{ride}').see('Vous pourrez signaler votre départ')
        p.go('essai').see('Banc d’essai')
        p.page.locator('.bloc', has_text='Claire').get_by_role('button', name='Aller 20 min avant le départ').last.click()
        p.go(f'course/{ride}').tap('Je pars chercher le client').tap('Je suis arrivé').tap('Le client est à bord').tap('Terminer la course').confirm('Terminer la course')
        p.see('Course terminée').tap('Facture').at('facture/').see('TVA')
        self.role(p, 'Claire').go(f'trajet/{ride}').see('Course terminée').see('points ajoutés à votre portefeuille')

    def test_sheet_stays_above_the_keyboard(self):
        p = self.demo()
        p.go('reserver').tap('Départ')
        field, sheet = p.page.get_by_role('searchbox'), p.page.locator('dialog[open]')
        p.page.wait_for_timeout(500)
        before = field.bounding_box()['y']
        # Le clavier d'un téléphone réduit la partie visible sans prévenir la page autrement.
        keyboard = "h => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => h }); visualViewport.dispatchEvent(new Event('resize')); }"
        p.page.evaluate(keyboard, 844 - 390)
        p.page.wait_for_timeout(400)
        box = sheet.bounding_box()
        self.assertAlmostEqual(box['y'] + box['height'], 844 - 390, delta=1)
        self.assertAlmostEqual(field.bounding_box()['y'], before, delta=1, msg='le champ ne bouge pas sous le doigt')
        field.fill('gare')
        expect(sheet.get_by_role('button', name='Gare de Lyon')).to_be_in_viewport()
        p.shot('clavier')
        p.page.evaluate(keyboard, 844)
        p.page.wait_for_timeout(400)
        box = sheet.bounding_box()
        self.assertAlmostEqual(box['y'] + box['height'], 844, delta=1)

    def test_address_search_fails_then_works(self):
        p = self.demo()
        p.go('reserver').tap('Départ')
        p.requests.down = True
        p.page.get_by_role('searchbox').fill('gare de lyon')
        sheet = p.page.locator('dialog[open]')
        expect(sheet.get_by_role('alert')).to_contain_text('ne répond pas')
        p.shot('adresse-en-panne')
        p.requests.down = False
        p.tap('Relancer la recherche')
        expect(sheet.get_by_role('button', name='Gare de Lyon')).to_be_visible()
        expect(sheet.get_by_role('alert')).to_have_count(0)

    def test_map_background_lost_then_found(self):
        p = self.demo()
        p.requests.down = True
        p.page.locator('a.course').first.click()
        p.at('trajet/')
        background = p.page.locator('.fond-de-carte')
        # Sans fond de carte, le tracé du trajet reste visible. L'attribut dit que l'échec a bien été constaté.
        expect(background).to_have_attribute('hidden', '', timeout=30_000)
        expect(p.page.locator('.schema path').first).to_be_visible()
        # Le réseau revient sans prévenir : la carte revient d'elle-même.
        p.requests.down = False
        ready = p.page.locator('.fond-de-carte[data-pret]')
        # Sans carte graphique, WebKit met parfois plus de dix secondes à dessiner la première image.
        expect(ready).to_be_visible(timeout=60_000)
        self.assertGreater(p.photo(lambda: route_seen(p.page)), 0.5, 'le trajet n’est pas visible sur la carte')
        # Le téléphone reprend la mémoire graphique pendant un guidage : le tracé reste, puis la carte revient avec l'application.
        p.page.evaluate("document.querySelector('.maplibregl-canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()")
        expect(background).to_be_hidden(timeout=8_000)
        expect(p.page.locator('.schema path').first).to_be_visible()
        p.page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(ready).to_be_visible(timeout=30_000)
        self.assertGreater(p.photo(lambda: route_seen(p.page)), 0.5, 'le trajet a disparu au retour de la carte')

    def test_backup_moves_to_another_phone(self):
        p = self.demo()
        p.go('compte')
        with p.page.expect_download() as d:
            p.tap('Sauvegarder')
        text = open(d.value.path(), encoding='utf-8').read()
        self.assertEqual(json.loads(text)['app'], 'robert')

        q = self.phone().open()
        q.tap('Je voyage').fill('Prénom', 'Léa').fill('Nom', 'Petit').fill('Téléphone', '0698765432').tap('Continuer').at('reserver').go('compte')
        q.page.locator('input[type=file]').set_input_files({'name': 'copie.json', 'mimeType': 'application/json', 'buffer': text.encode()})
        q.confirm('Remplacer').see('Claire', timeout=15_000)
        # Un téléphone neuf reprend la sauvegarde dès l'accueil, sans créer de compte.
        r = self.phone().open()
        r.page.locator('input[type=file]').set_input_files({'name': 'copie.json', 'mimeType': 'application/json', 'buffer': text.encode()})
        r.see('Claire', timeout=15_000)

    def test_text_is_never_read_as_code(self):
        p = self.phone().open('inscription/client')
        p.fill('Prénom', '<img src=x onerror=alert(1)>').fill('Nom', '"><script>alert(2)</script>').fill('Téléphone', '0698765432').tap('Continuer').at('reserver')
        self.assertEqual(p.page.locator('main img[src=x], main script').count(), 0)
        p.see('<img src=x onerror=alert(1)>')

    @unittest.skipIf(BROWSER != 'chromium', 'la coupure du réseau se simule avec Chromium')
    def test_opens_and_books_without_network(self):
        p = self.demo()
        p.page.evaluate('navigator.serviceWorker.ready.then(() => 0)')
        p.context.set_offline(True)
        p.requests.down = True
        p.page.reload()
        p.at('trajets').see('Hors connexion')
        p.go('reserver')
        p.page.locator('.habitude').first.click()
        p.see('Le prix repose sur une distance estimée').tap('Demander à').at('trajet/').see('Demande envoyée à')
