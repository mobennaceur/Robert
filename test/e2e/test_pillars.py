"""Green, Safe, Score, Life et Rewards : les démonstrations demandées, jouées par les gestes d'une personne dans la ville de simulation."""
import json
import re
import subprocess
import unittest

from harness import ROOT, Case, expect

ITALIE = 'Place d’Italie'


class Pillars(Case):
    def city(self, role='client', kept=None):
        p = self.phone(service_workers='block')
        store = {'reglages': json.dumps({'role': role, 'pace': 14, 'display': 'network', 'light': 'nuit'}), **(kept or {})}
        p.context.add_init_script(''.join(f"localStorage.getItem('robert.{k}') || localStorage.setItem('robert.{k}', {json.dumps(v)});" for k, v in store.items()))
        p.page.goto(p.root)
        expect(p.page.locator('.panneau')).to_be_visible(timeout=30_000)
        return p

    def panel(self, p, name, timeout=20_000):
        expect(p.page.locator(f'.panneau[aria-label="{name}"]')).to_be_visible(timeout=timeout)

    def tap(self, p, name, exact=False):
        p.page.get_by_role('button', name=name, exact=exact).first.click()

    def pillar(self, p, name):
        p.page.locator('.rail').get_by_role('button', name=name).click()

    def board(self, p, by=None):
        """Va de l'accueil jusqu'à bord, en choisissant la première voiture du tri demandé."""
        self.tap(p, ITALIE)
        self.panel(p, 'Propositions')
        if by:
            self.tap(p, by)
            expect(p.page.get_by_role('button', name=by)).to_have_attribute('aria-pressed', 'true')
        for _ in range(6):
            p.page.locator('.panneau .agir').click()
            seen = p.page.locator('.panneau[aria-label="Votre chauffeur arrive"], .panneau[aria-label="Propositions"]')
            expect(seen).to_be_visible(timeout=45_000)
            if p.page.locator('.panneau[aria-label="Votre chauffeur arrive"]').count():
                break
        dialog = p.page.get_by_role('dialog', name='Signal de rencontre')
        expect(dialog).to_be_visible(timeout=60_000)
        dialog.get_by_role('button', name='Je suis à bord').click()
        self.panel(p, 'À bord')

    def provoke(self, p, name):
        """Demande une situation d'essai. Trop près du départ, l'application dit d'attendre : l'essai attend, comme une personne."""
        choice = p.page.get_by_role('button', name=name)
        for _ in range(12):
            choice.first.click()
            p.page.wait_for_timeout(500)
            if not choice.count():
                return
            p.page.wait_for_timeout(2_500)
        self.fail(f'« {name} » reste impossible')

    def number(self, text):
        return int(re.sub(r'\D', '', text))

    def test_an_electric_ride_earns_a_receipt_and_points(self):
        p = self.city()
        self.pillar(p, 'Rewards')
        before = self.number(p.page.locator('.mesure .chiffres').get_attribute('aria-label'))
        self.pillar(p, 'Trajet')
        self.board(p, 'Plus propre')
        expect(p.page.locator('.veille')).to_contain_text('Sur le trajet prévu')
        expect(p.page.locator('.veille')).to_contain_text('km/h')
        self.panel(p, 'Arrivée', timeout=150_000)
        self.tap(p, 'Je suis à l’intérieur')
        self.panel(p, 'Course terminée')
        end = p.page.locator('.panneau')
        expect(end).to_contain_text('CO₂e de ce trajet, estimé')
        expect(end).to_contain_text('sans échappement')
        gained = self.number(re.search(r'\+\s*(\d+) points', end.inner_text()).group(1))
        self.tap(p, 'Voir le calcul')
        receipt = p.page.locator('.defile')
        expect(receipt).to_contain_text('Émis à l’échappement')
        expect(receipt).to_contain_text('0,048 kg par kWh')
        self.pillar(p, 'Rewards')
        expect(p.page.locator('.rangs').last).to_contain_text('sans échappement')
        after = self.number(p.page.locator('.mesure .chiffres').get_attribute('aria-label'))
        # Une mission peut aboutir avec ce trajet : le solde monte au moins des points annoncés.
        self.assertGreaterEqual(after, before + gained)
        # Le parcours d'essai se valide avec ces faits.
        self.pillar(p, 'Trajet')
        self.tap(p, 'Terminer')
        self.tap(p, 'Essayer Green')
        expect(p.page.locator('.essais .fait')).to_have_count(4)
        self.assertEqual(p.errors, [])

    def test_a_long_stop_is_questioned_then_help_is_asked(self):
        p = self.city()
        self.board(p)
        p.page.wait_for_timeout(5_000)
        self.pillar(p, 'Safe')
        self.provoke(p, 'Un arrêt long')
        self.panel(p, 'Vérification du trajet', timeout=45_000)
        expect(p.page.locator('.panneau')).to_contain_text('arrêtée depuis')
        expect(p.page.locator('.panneau')).to_contain_text('répond : un bouchon', timeout=30_000)
        self.tap(p, 'Ça ne va pas')
        expect(p.page.locator('.panneau')).to_contain_text('ne voit rien de votre réponse')
        p.page.locator('.panneau .agir').click()
        hold = p.page.get_by_role('button', name='Je suis en danger')
        # Un simple appui ne lance rien.
        hold.click()
        expect(p.page.get_by_role('heading', name='Que se passe-t-il ?')).to_be_visible()
        box = hold.bounding_box()
        p.page.mouse.move(box['x'] + 40, box['y'] + 20)
        p.page.mouse.down()
        p.page.wait_for_timeout(1_500)
        p.page.mouse.up()
        expect(p.page.get_by_role('heading', name='Alerte lancée')).to_be_visible()
        expect(p.page.locator('.defile')).to_contain_text('Sofia a vu l’alerte', timeout=20_000)
        # La simulation n'appelle jamais les secours : aucun lien ne compose un numéro.
        self.assertEqual(p.page.locator('a[href^="tel:"], a[href^="sms:114"]').count(), 0)
        p.page.get_by_text('Appeler le 17', exact=True).click()
        expect(p.page.locator('.annonce')).to_contain_text('aucun appel n’est passé')
        self.tap(p, 'Je n’ai plus besoin d’aide')
        p.page.get_by_label('Votre code à quatre chiffres').fill('0000')
        self.tap(p, 'Terminer', exact=True)
        expect(p.page.locator('.annonce')).to_contain_text('pas le bon')
        p.page.get_by_label('Votre code à quatre chiffres').fill('2580')
        self.tap(p, 'Terminer', exact=True)
        expect(p.page.locator('.bouclier.alerte')).to_have_count(0)
        self.assertEqual(p.errors, [])

    def test_a_relative_follows_from_another_phone(self):
        relay = subprocess.Popen(['node', 'test/relay.ts'], cwd=ROOT, stdout=subprocess.PIPE, text=True)
        self.addCleanup(relay.wait)
        self.addCleanup(relay.terminate)
        p = self.city(kept={'relais': relay.stdout.readline().strip()})
        self.board(p)
        self.tap(p, 'suit')
        expect(p.page.locator('.defile')).to_contain_text('Ce que voit votre proche')
        self.tap(p, 'Copier le lien')
        self.tap(p, 'Envoyer à quelqu’un')
        text = p.shared()['text']
        self.assertTrue(text.startswith('[Simulation'), 'un message d’essai s’annonce comme tel')
        link = re.search(r'https?://\S+/proche\.html#/s/\S+', text).group(0)
        # Le proche ouvre le lien sur son propre téléphone, sans compte.
        other = self.phone(service_workers='block')
        other.page.goto(link)
        follow = other.page.locator('.panneau[aria-label="Suivi du trajet"]')
        expect(follow).to_be_visible(timeout=30_000)
        expect(follow).to_contain_text('Camille est en route vers Place d’Italie')
        expect(follow).to_contain_text(re.compile(r'[A-Z]U-\d{3}-[A-Z]{2}'))
        self.assertNotIn('€', follow.inner_text(), 'le prix ne regarde pas le proche')
        expect(other.page.locator('.monde')).to_have_text('Simulation')
        expect(p.page.locator('.defile')).to_contain_text('Votre proche', timeout=15_000)
        # L'alerte arrive sur son écran, et sa réponse revient.
        self.tap(p, 'Fermer')
        self.tap(p, 'Demander de l’aide')
        self.tap(p, 'Je ne suis pas à l’aise')
        expect(follow).to_contain_text('Camille demande de l’aide', timeout=15_000)
        other.page.get_by_role('button', name='J’ai vu, j’appelle Camille').click()
        expect(p.page.locator('.defile')).to_contain_text('Votre proche a vu l’alerte', timeout=15_000)
        self.assertEqual(p.errors + other.errors, [])

    def test_without_a_relay_the_screen_shows_the_plain_message(self):
        """Aucun relais ne répond : l'écran montre le message qui part, jamais un suivi que personne ne verrait."""
        p = self.city(kept={'relais': 'ws://127.0.0.1:9/mqtt'})
        self.tap(p, ITALIE)
        self.panel(p, 'Propositions')
        for _ in range(6):
            p.page.locator('.panneau .agir').click()
            seen = p.page.locator('.panneau[aria-label="Votre chauffeur arrive"], .panneau[aria-label="Propositions"]')
            expect(seen).to_be_visible(timeout=45_000)
            if p.page.locator('.panneau[aria-label="Votre chauffeur arrive"]').count():
                break
        p.page.locator('.panneau .actions').get_by_role('button', name=re.compile('suit|Partager')).first.click()
        sheet = p.page.locator('.defile')
        expect(sheet).to_contain_text('Aucun relais ne répond', timeout=30_000)
        expect(sheet).to_contain_text('Ce que reçoit votre proche')
        expect(sheet.locator('blockquote')).to_contain_text(re.compile(r'plaque [A-Z]U-\d{3}-[A-Z]{2}'))
        self.assertNotIn('http', sheet.locator('blockquote').inner_text())
        expect(sheet).not_to_contain_text('Position en direct')
        self.tap(p, 'Réessayer le lien')
        expect(sheet).to_contain_text('Aucun relais ne répond', timeout=30_000)
        # Le navigateur note chaque relais injoignable : c'est l'objet de cet essai.
        p.errors[:] = [e for e in p.errors if 'WebSocket' not in e]

    def test_a_detour_is_shown_and_an_incident_is_followed(self):
        p = self.city()
        self.board(p)
        p.page.wait_for_timeout(5_000)
        self.pillar(p, 'Safe')
        self.provoke(p, 'Un détour')
        self.panel(p, 'Vérification du trajet', timeout=60_000)
        expect(p.page.locator('.panneau')).to_contain_text('de plus')
        self.tap(p, 'Tout va bien')
        self.panel(p, 'À bord')
        expect(p.page.locator('.veille')).to_contain_text('Le prix ne change pas')
        # Un détour peut ajouter cinq kilomètres, soit plusieurs minutes même en accéléré.
        self.panel(p, 'Arrivée', timeout=330_000)
        self.tap(p, 'Je suis à l’intérieur')
        self.tap(p, 'Signaler')
        self.tap(p, 'Objet oublié')
        p.page.get_by_label('Ce qui s’est passé, en quelques mots').fill('Un parapluie bleu')
        self.tap(p, 'Ouvrir un dossier')
        expect(p.page.locator('.defile')).to_contain_text(re.compile(r'Dossier S\d{6}-'))
        expect(p.page.locator('.defile')).to_contain_text('clos', timeout=60_000)
        self.assertEqual(p.errors, [])

    def test_a_driver_measures_contests_and_spends(self):
        p = self.city('driver')
        # Avant même de rouler : ce que laisse une heure, et l'échéance qui presse. Chaque ligne ouvre son détail.
        brief = p.page.locator('.panneau .rangs .rang')
        expect(brief.first).to_contain_text(re.compile(r'laisse une heure.*une fois tout payé.*\d+,\d\d', re.S))
        hour = brief.first.locator('b').inner_text()
        brief.nth(1).click()
        expect(p.page.locator('.panneau')).to_contain_text('Un rappel arrive un mois avant')
        self.pillar(p, 'Route')
        brief.first.click()
        expect(p.page.locator('.panneau')).to_contain_text('Cotisations')
        self.pillar(p, 'Score')
        self.tap(p, 'Contester')
        self.tap(p, 'Le GPS s’est trompé')
        expect(p.page.locator('.evenements')).to_contain_text('Contesté')
        self.pillar(p, 'Life')
        # Les relevés d'une autre plateforme entrent dans le même calcul.
        self.tap(p, 'Ajouter ma semaine sur une autre plateforme')
        for label, value in (('Plateforme', 'Plateforme B'), ('Payé par les clients', '412,50'), ('Prélevé par la plateforme', '103,10'), ('Heures en ligne', '15,5'), ('Kilomètres roulés', '260'), ('Nombre de courses', '19')):
            p.page.get_by_label(label, exact=label == 'Plateforme').fill(value)
        self.tap(p, 'Ajouter ce relevé')
        expect(p.page.locator('.annonce')).to_contain_text('toutes vos plateformes')
        expect(p.page.locator('.panneau')).to_contain_text('Plateforme B')
        self.tap(p, 'Voir les prochaines sorties')
        expect(p.page.locator('.panneau')).to_contain_text('Concert d’essai, Salle bleue')
        self.tap(p, 'Voir les bornes libres')
        expect(p.page.locator('.panneau')).to_contain_text('2 sur 3 libres')
        self.tap(p, 'Dépenses', exact=True)
        p.page.get_by_label('Montant, en euros').fill('14,20')
        p.page.get_by_label('Quantité, en kWh').fill('41,5')
        self.tap(p, 'Noter', exact=True)
        expect(p.page.locator('.annonce')).to_contain_text('mesurer vos émissions')
        expect(p.page.locator('.partie').last).to_contain_text('14,20')
        self.pillar(p, 'Rewards')
        before = self.number(p.page.locator('.mesure .chiffres').get_attribute('aria-label'))
        self.tap(p, 'Échanger')
        expect(p.page.locator('.annonce')).to_contain_text('ajoutés à vos revenus')
        expect(p.page.locator('.mesure .chiffres')).not_to_have_attribute('aria-label', f'{before} points')
        # Une course de bout en bout, mesurée seconde par seconde.
        self.pillar(p, 'Route')
        # Le relevé et la recharge notés plus haut ont changé ce que laisse une heure.
        expect(brief.first.locator('b')).not_to_have_text(hour)
        self.tap(p, 'Me mettre en ligne')
        self.panel(p, 'Demande', timeout=90_000)
        expect(p.page.locator('.panneau')).to_contain_text('tout payé')
        p.page.locator('.panneau .agir:not([aria-disabled=true])').click()
        dialog = p.page.get_by_role('dialog', name='Signal de rencontre')
        expect(dialog).to_be_visible(timeout=90_000)
        dialog.get_by_role('button', name='est à bord').click()
        self.panel(p, 'Course terminée', timeout=200_000)
        expect(p.page.locator('.panneau')).to_contain_text(re.compile(r'Cette conduite vaut \d+ sur 100'))
        self.assertEqual(p.errors, [])


if __name__ == '__main__':
    unittest.main()
