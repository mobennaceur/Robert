"""Carte vivante : parcours complets du client et du chauffeur dans la ville de simulation, par les seuls gestes d'une personne."""
import json
import re
import unittest

from harness import Case, expect

FAST = 14


class Live(Case):
    def city(self, role='client', phone='', **settings):
        """Ouvre la carte. Le temps accéléré ne concerne que les trajets : les décisions gardent leur rythme. `phone` : particularité du téléphone."""
        p = self.phone(service_workers='block')
        if phone:
            p.context.add_init_script(phone)
        kept = json.dumps({'role': role, 'pace': FAST, 'display': 'network', 'light': 'nuit', **settings})
        p.context.add_init_script(f"localStorage.getItem('robert.reglages') || localStorage.setItem('robert.reglages', {json.dumps(kept)})")
        p.page.goto(p.root)
        expect(p.page.locator('.panneau')).to_be_visible(timeout=30_000)
        return p

    def panel(self, p, name, timeout=20_000):
        expect(p.page.locator(f'.panneau[aria-label="{name}"]')).to_be_visible(timeout=timeout)

    def tap(self, p, name):
        p.page.get_by_role('button', name=name).first.click()

    def test_client_rides_to_the_door(self):
        p = self.city()
        self.tap(p, 'Où allez-vous')
        p.page.get_by_label('Arrivée').fill('bastille')
        p.page.locator('.resultats').get_by_text('Place de la Bastille').click()
        self.panel(p, 'Propositions')
        offers = p.page.locator('.offre')
        expect(offers.first).to_be_visible()
        # Un retour coûte moins cher qu'une voiture qui vient exprès.
        text = offers.all_inner_texts()
        price = lambda t: float(re.search(r'([\d,]+)\s€', t).group(1).replace(',', '.'))
        back, direct = [t for t in text if 'sur sa route' in t], [t for t in text if 'vient exprès' in t]
        if back and direct:
            self.assertLess(price(back[0]), price(direct[0]))
        self.tap(p, 'Monter avec')
        # Un chauffeur peut passer : la personne choisit alors une autre voiture.
        for _ in range(4):
            seen = p.page.locator('.panneau[aria-label="Votre chauffeur arrive"], .panneau[aria-label="Propositions"]')
            expect(seen).to_be_visible(timeout=45_000)
            if p.page.locator('.panneau[aria-label="Votre chauffeur arrive"]').count():
                break
            p.page.locator('.panneau .agir').click()
        self.panel(p, 'Votre chauffeur arrive')
        self.assertRegex(p.page.locator('.plaque-mot').inner_text(), r'^[A-Z]U-\d{3}-[A-Z]{2}$')
        expect(p.page.get_by_role('dialog', name='Signal de rencontre')).to_be_visible(timeout=60_000)
        p.page.get_by_role('dialog').get_by_role('button', name='Je suis à bord').click()
        self.panel(p, 'À bord')
        self.panel(p, 'Arrivée', timeout=150_000)
        self.tap(p, 'Je suis à l’intérieur')
        self.panel(p, 'Course terminée')
        self.tap(p, 'Terminer')
        self.tap(p, 'Mon espace')
        self.tap(p, 'Mes trajets')
        expect(p.page.locator('.trajets li')).to_have_count(1)
        expect(p.page.locator('.trajets')).to_contain_text('Place de la Bastille')
        self.assertEqual(p.errors, [])

    def test_a_phone_that_skips_images_keeps_its_map(self):
        """Sans dessin accéléré, et avec des images datées cinq secondes trop tôt : la carte à plat se cadre quand même sur le trajet."""
        p = self.city(phone="""
            const { getContext } = HTMLCanvasElement.prototype;
            HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind.startsWith('webgl') ? null : getContext.call(this, kind, ...rest); };
            const later = window.requestAnimationFrame.bind(window);
            window.requestAnimationFrame = (run) => later((t) => run(t - 5000));
        """)
        self.panel(p, 'Destination')
        expect(p.page.locator('.ville')).to_have_attribute('data-fond', 'plan', timeout=15_000)
        self.tap(p, 'Place d’Italie')
        self.panel(p, 'Propositions')
        p.page.wait_for_timeout(3_000)
        # Les deux rubans du trajet, peints sur le calque : quelques milliers de points très colorés au-dessus du panneau.
        painted = p.page.evaluate("""() => {
            const c = document.querySelector('.calque');
            const d = c.getContext('2d').getImageData(0, 0, c.width, Math.round(c.height * 0.4)).data;
            let n = 0;
            for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 220 && Math.max(d[i], d[i + 1], d[i + 2]) > 200) n++;
            return n;
        }""")
        self.assertGreater(painted, 3_000, 'le trajet n’est pas visible sur la carte à plat')

    def test_driver_sells_the_way_home(self):
        p = self.city('driver')
        self.panel(p, 'Hors ligne')
        self.tap(p, 'Me mettre en ligne')
        self.panel(p, 'Autour de moi')
        self.assertEqual(p.page.locator('.quatre span').all_inner_texts()[3], 'en route')
        # Toucher un nombre isole ces personnes sur la carte.
        searching = p.page.locator('.quatre button', has_text='cherche')
        searching.click()
        expect(searching).to_have_attribute('aria-pressed', 'true')
        searching.click()
        self.tap(p, 'Je rentre à Ivry')
        self.tap(p, 'Ouvrir mon retour')
        self.panel(p, 'Demande', timeout=90_000)
        expect(p.page.locator('.panneau')).to_contain_text('Votre heure passe de')
        # Le bouton attend un instant : une demande qui s'ouvre sous le doigt n'est pas acceptée par erreur.
        p.page.locator('.panneau .agir:not([aria-disabled=true])').click()
        self.panel(p, 'En route vers votre client')
        expect(p.page.get_by_role('link', name='Waze')).to_have_attribute('href', re.compile(r'^https://waze\.com/ul\?ll=48\.'))
        expect(p.page.get_by_role('dialog', name='Signal de rencontre')).to_be_visible(timeout=90_000)
        p.page.get_by_role('dialog').get_by_role('button', name='est à bord').click()
        self.panel(p, 'Client à bord')
        self.panel(p, 'Course terminée', timeout=200_000)
        self.tap(p, 'Continuer')
        self.tap(p, 'Mon espace')
        self.tap(p, 'Ma journée')
        expect(p.page.locator('.journee')).to_contain_text('€')
        self.assertEqual(p.errors, [])

    def test_the_law_decides_what_is_shown(self):
        """Avant une réservation : des directions seules, ou des voitures en différé et sans nom."""
        p = self.city()
        self.tap(p, 'Simulation')
        expect(p.page.locator('.panneau')).to_contain_text('rien n’est facturé')
        self.tap(p, 'Directions')
        self.assertEqual(json.loads(p.page.evaluate("localStorage.getItem('robert.reglages')"))['display'], 'directions')
        self.tap(p, 'Nadia, chauffeuse')
        self.panel(p, 'Hors ligne')
        self.assertEqual(p.errors, [])

    def test_every_control_answers(self):
        """Aucun bouton mort : chaque commande de l'accueil et des réglages change quelque chose."""
        p = self.city()
        for name, panel in [('Sur la carte', 'Choisir sur la carte'), ('Mon espace', 'Mon espace'), ('Simulation', 'Simulation')]:
            self.tap(p, name)
            self.panel(p, panel)
            self.tap(p, 'Fermer' if panel != 'Choisir sur la carte' else 'Retour')
            self.panel(p, 'Destination')
        # Choisir un point approche la carte de la rue : revenue à l'accueil, elle montre de nouveau les retours alentour.
        expect(p.page.locator('.phrase')).to_contain_text('à vide', timeout=10_000)
        # Un appui long sur la carte vaut une destination.
        p.page.mouse.move(260, 300)
        p.page.mouse.down()
        p.page.wait_for_timeout(750)
        p.page.mouse.up()
        self.panel(p, 'Propositions')
        self.tap(p, 'Retour')
        self.panel(p, 'Destination')
        self.tap(p, 'Mon espace')
        p.page.get_by_role('switch', name='Sons').click()
        self.assertFalse(json.loads(p.page.evaluate("localStorage.getItem('robert.reglages')"))['sound'])
        self.tap(p, 'Jour')
        expect(p.page.locator('html')).to_have_attribute('data-lumiere', 'jour')
        self.tap(p, 'Nuit')
        p.page.get_by_role('link', name='Réserver pour un autre jour').click()
        p.page.wait_for_url(re.compile('activite.html'))
        p.page.get_by_role('link', name='La carte').click()
        expect(p.page.locator('.panneau')).to_be_visible(timeout=30_000)
        self.assertEqual(p.errors, [])

    def test_old_links_still_open(self):
        p = self.phone(service_workers='block')
        p.page.goto(p.root + '#/inscription/client')
        p.page.wait_for_url(re.compile(r'activite\.html#/inscription/client'))
        self.assertEqual(p.errors, [])


if __name__ == '__main__':
    unittest.main()
