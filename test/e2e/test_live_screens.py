"""Écrans de la carte vivante, dans les deux thèmes, sur le plus petit téléphone et en très grand texte : accessibilité et débordements."""
import json

from harness import Case, expect
from test_screens import AXE, WIDE

# Un texte coupé, ou un élément du panneau qui sort de l'écran. Les rangées qui défilent exprès sont mises à part.
OUTSIDE = """() => {
  const width = document.documentElement.clientWidth, dock = document.querySelector('[role=dialog]') ?? document.querySelector('.panneau');
  const beyond = (e) => e.getBoundingClientRect().width && e.getBoundingClientRect().right > width + 1;
  const out = [...dock.querySelectorAll('*')].filter((e) => beyond(e) && !e.closest('.lieux, svg') && ![...e.children].some(beyond));
  const cut = [...dock.querySelectorAll('button, a, h1, h2, b')].filter((e) => !e.closest('.lieux') && e.scrollWidth > e.clientWidth + 3 && getComputedStyle(e).display !== 'inline');
  const box = dock.querySelector('.corps'), rolls = box && box.scrollHeight > box.clientHeight + 1;
  const low = [...dock.querySelectorAll('.corps .agir')].filter((e) => !rolls && e.getBoundingClientRect().bottom > innerHeight + 1);
  return [...out, ...cut, ...low].map((e) => `${e.tagName} ${e.className} « ${(e.innerText ?? '').slice(0, 40)} »`)
    .concat(rolls && getComputedStyle(document.documentElement).fontSize === '16px' && innerHeight > 800 ? ['le panneau doit défiler au lieu de tenir à l’écran'] : []);
}"""


class LiveScreens(Case):
    def city(self, role, light, text=16, **options):
        p = self.phone(service_workers='block', **options)
        # Axe est chargé hors de la page : la politique de sécurité du site refuse tout script ajouté, et c'est voulu.
        p.context.add_init_script(AXE)
        kept = json.dumps({'role': role, 'pace': 14, 'display': 'network', 'light': light})
        p.context.add_init_script(f"localStorage.getItem('robert.reglages') || localStorage.setItem('robert.reglages', {json.dumps(kept)})")
        p.context.add_init_script(f"addEventListener('DOMContentLoaded', () => {{ document.documentElement.style.fontSize = '{text}px' }})")
        p.page.goto(p.root)
        expect(p.page.locator('.panneau')).to_be_visible(timeout=30_000)
        self.problems, self.name = [], f'{role}-{light}-{text}'
        return p

    def look(self, p, name):
        p.page.wait_for_timeout(700)
        found = p.page.evaluate("""async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }))
          .violations.flatMap((v) => v.nodes.map((n) => `${v.id} : ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`))""")
        self.problems += [f'{name}, {f}' for f in found]
        self.problems += [f'{name}, sort de l’écran ou coupé : {f}' for f in p.page.evaluate(OUTSIDE)]
        extra = p.page.evaluate(WIDE)
        if extra > 0:
            self.problems.append(f'{name}, déborde de {extra} px en largeur')
        p.shot(f'carte-{self.name}-{name}', False)

    def tap(self, p, name):
        p.page.get_by_role('button', name=name).first.click()

    def panel(self, p, name, timeout=20_000):
        expect(p.page.locator(f'.panneau[aria-label="{name}"]')).to_be_visible(timeout=timeout)

    def done(self, p):
        self.assertEqual(p.errors, [])
        problems = sorted(set(self.problems))
        self.assertEqual(len(problems), 0, '\n' + '\n'.join(problems))

    def sheets(self, p):
        """Écrans ouverts depuis l'accueil, communs aux deux rôles."""
        self.tap(p, 'Mon espace')
        self.look(p, 'espace')
        self.tap(p, 'Fermer')
        self.tap(p, 'Simulation')
        self.look(p, 'simulation')
        self.tap(p, 'Essayer avec de vrais téléphones')
        self.look(p, 'salon')
        self.tap(p, 'Fermer')

    def search(self, p):
        self.look(p, 'accueil')
        self.tap(p, 'Où allez-vous')
        self.look(p, 'recherche')
        p.page.get_by_label('Arrivée').fill('bastille')
        p.page.locator('.resultats').get_by_text('Place de la Bastille').click()
        expect(p.page.locator('.offre').first).to_be_visible(timeout=20_000)
        self.look(p, 'propositions')

    def client(self, light, **options):
        p = self.city('client', light, **options)
        self.sheets(p)
        self.search(p)
        for _ in range(5):
            self.tap(p, 'Monter avec')
            seen = p.page.locator('.panneau[aria-label="Votre chauffeur arrive"], .panneau[aria-label="Propositions"]')
            if p.page.locator('.panneau[aria-label="Propositions"]').count() == 0:
                self.look(p, 'attente')
            expect(seen).to_be_visible(timeout=45_000)
            if p.page.locator('.panneau[aria-label="Votre chauffeur arrive"]').count():
                break
        self.look(p, 'approche')
        dialog = p.page.get_by_role('dialog', name='Signal de rencontre')
        expect(dialog).to_be_visible(timeout=60_000)
        self.look(p, 'signal')
        dialog.get_by_role('button', name='Je suis à bord').click()
        self.panel(p, 'À bord')
        self.look(p, 'a-bord')
        self.panel(p, 'Arrivée', timeout=150_000)
        self.look(p, 'porte')
        self.tap(p, 'Je suis à l’intérieur')
        self.panel(p, 'Course terminée')
        self.look(p, 'bilan')
        self.tap(p, 'Voir mes trajets')
        self.look(p, 'trajets')
        self.done(p)

    def driver(self, light, **options):
        p = self.city('driver', light, **options)
        self.look(p, 'hors-ligne')
        self.tap(p, 'Me mettre en ligne')
        self.panel(p, 'Autour de moi')
        self.look(p, 'en-ligne')
        self.tap(p, 'Je rentre à Ivry')
        self.look(p, 'retour')
        self.tap(p, 'Ouvrir mon retour')
        self.panel(p, 'Demande', timeout=90_000)
        self.look(p, 'demande')
        p.page.locator('.panneau .agir:not([aria-disabled=true])').click()
        self.panel(p, 'En route vers votre client')
        self.look(p, 'approche')
        dialog = p.page.get_by_role('dialog', name='Signal de rencontre')
        expect(dialog).to_be_visible(timeout=90_000)
        dialog.get_by_role('button', name='est à bord').click()
        self.panel(p, 'Client à bord')
        self.look(p, 'a-bord')
        self.panel(p, 'Course terminée', timeout=200_000)
        self.look(p, 'bilan')
        self.tap(p, 'Continuer')
        self.tap(p, 'Ma journée')
        self.look(p, 'journee')
        self.done(p)

    def test_client_by_day(self):
        self.client('jour')

    def test_driver_by_night(self):
        self.driver('nuit')

    def test_driver_by_day(self):
        self.driver('jour')

    def test_client_on_the_smallest_phone(self):
        self.client('nuit', viewport={'width': 320, 'height': 568})

    def test_text_twice_as_large(self):
        p = self.city('client', 'nuit', text=32)
        self.sheets(p)
        self.search(p)
        self.done(p)

    def test_driver_with_text_twice_as_large(self):
        self.driver('nuit', text=32)
