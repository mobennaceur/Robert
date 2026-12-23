"""Tous les écrans, dans les deux thèmes : accessibilité (WCAG 2.1 A et AA), débordement, erreurs. Les captures servent à la revue visuelle."""
import re

from harness import ROOT, Case

AXE = (ROOT / 'node_modules' / 'axe-core' / 'axe.min.js').read_text()
# Zoom et police agrandie : le texte doit rester lisible sans défilement horizontal.
WIDE = 'document.documentElement.scrollWidth - document.documentElement.clientWidth'


class Screens(Case):
    def check(self, p, name, full=True):
        p.page.wait_for_timeout(350)
        found = p.page.evaluate("""async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }))
          .violations.flatMap((v) => v.nodes.map((n) => `${v.id} : ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`))""")
        for f in found:
            self.problems.append(f'{name}, {f}')
        extra = p.page.evaluate(WIDE)
        if extra > 0:
            self.problems.append(f'{name}, déborde de {extra} px en largeur')
        p.shot(name, full)

    def visit(self, theme):
        self.problems = []
        p = self.phone()
        # Axe est chargé hors de la page : la politique de sécurité du site refuse tout script ajouté, et c'est voulu.
        p.context.add_init_script(AXE)
        p.open()
        t = theme[0]
        self.check(p, f'{t}-01-accueil')
        for i, role in enumerate(('client', 'chauffeur')):
            p.go(f'inscription/{role}')
            self.check(p, f'{t}-0{i + 2}-inscription-{role}')
        p.open().tap('Essai avec données fictives').at('trajets', timeout=40_000)
        p.go('compte')
        p.page.get_by_role('radio', name=theme.capitalize()).click()
        p.page.wait_for_timeout(300)
        self.check(p, f'{t}-10-compte-client')
        p.go('trajets')
        self.check(p, f'{t}-11-trajets')
        p.page.locator('a.course').first.click()
        p.at('trajet/').page.wait_for_timeout(900)
        self.check(p, f'{t}-12-trajet')
        p.tap('Preuve de réservation')
        self.check(p, f'{t}-13-preuve', full=False)
        p.tap('Fermer')
        for hash, name in (('avantages', '14-avantages'), ('notifications', '15-notifications'), ('confidentialite', '16-confidentialite')):
            p.go(hash)
            self.check(p, f'{t}-{name}')
        p.go('reserver')
        self.check(p, f'{t}-17-reserver-vide')
        p.tap('Départ')
        self.check(p, f'{t}-18-adresse', full=False)
        p.tap('Fermer')
        p.page.locator('.habitude').first.click()
        p.see('Prix ferme')
        self.check(p, f'{t}-19-reserver')
        p.page.locator('button.ligne', has_text='passager').click()
        self.check(p, f'{t}-20-options', full=False)
        p.tap('Fermer').tap('Quand')
        self.check(p, f'{t}-21-heure', full=False)
        p.tap('Fermer').tap('Avec')
        self.check(p, f'{t}-22-avec', full=False)
        p.tap('Fermer').go('essai').see('Banc d’essai')
        self.check(p, f'{t}-23-essai')

        p.page.locator('button.ligne', has_text='Karim').first.click()
        p.at('agenda')
        self.check(p, f'{t}-30-agenda')
        for hash, name in (('demandes', '31-demandes'), ('revenus', '32-revenus'), ('factures', '33-factures'), ('clientele', '34-clientele'), ('historique', '35-historique'), ('dossier', '36-dossier'), ('ma-page', '37-ma-page'), ('tarif', '38-tarif'), ('horaires', '39-horaires'), ('confreres', '40-confreres'), ('compte', '41-compte-chauffeur')):
            p.go(hash)
            self.check(p, f'{t}-{name}')
        p.go('demandes').tap('nets pour vous')
        self.check(p, f'{t}-42-revenu-course', full=False)
        p.tap('Fermer').go('agenda')
        p.tap('Ajouter une course').at('ajouter/')
        self.check(p, f'{t}-43-ajouter')
        p.go('agenda')
        p.page.locator('a[href^="#/course/"]').first.click()
        p.at('course/').page.wait_for_timeout(700)
        self.check(p, f'{t}-44-course')
        p.go('ma-page').tap('Voir ce que voit le client').at('c/').see('Réserver avec')
        self.check(p, f'{t}-45-page-publique')
        p.go('pilotage').see('Test terrain')
        self.check(p, f'{t}-50-pilotage')
        p.page.locator('a[href^="#/pilotage/chauffeur/"]').first.click()
        p.see('Pièces')
        self.check(p, f'{t}-51-dossier-verifie')
        p.go('adresse-inconnue')
        self.check(p, f'{t}-60-introuvable')
        problems = sorted(set(self.problems))
        self.assertEqual(len(problems), 0, '\n' + '\n'.join(problems))

    def test_night(self):
        self.visit('nuit')

    def test_day(self):
        self.visit('jour')
