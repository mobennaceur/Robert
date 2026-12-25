"""Écrans de la carte vivante, dans les deux thèmes, sur le plus petit téléphone et en très grand texte : accessibilité et débordements."""
import json

from harness import Case, expect
from test_screens import AXE, GRADIENT, WIDE

# Un texte coupé, ou un élément du panneau qui sort de l'écran. Les rangées qui défilent exprès sont mises à part.
OUTSIDE = """() => {
  const width = document.documentElement.clientWidth, dock = document.querySelector('[role=dialog]') ?? document.querySelector('.panneau');
  const beyond = (e) => e.getBoundingClientRect().width && e.getBoundingClientRect().right > width + 1;
  const out = [...dock.querySelectorAll('*')].filter((e) => beyond(e) && !e.closest('.lieux, svg') && ![...e.children].some(beyond));
  const cut = [...dock.querySelectorAll('button, a, h1, h2, b')].filter((e) => !e.closest('.lieux') && e.scrollWidth > e.clientWidth + 3 && getComputedStyle(e).display !== 'inline');
  const box = dock.querySelector('.corps'), rolls = box && box.scrollHeight > box.clientHeight + 1;
  const low = [...dock.querySelectorAll('.corps .agir')].filter((e) => !rolls && e.getBoundingClientRect().bottom > innerHeight + 1);
  const head = Math.max(...[...document.querySelectorAll('.haut > *')].map((e) => e.getBoundingClientRect().bottom));
  return [...out, ...cut, ...low].map((e) => `${e.tagName} ${e.className} « ${(e.innerText ?? '').slice(0, 40)} »`)
    .concat(dock.matches('.panneau') && dock.getBoundingClientRect().top < head ? ['le panneau passe sous l’en-tête'] : [])
    .concat(rolls && getComputedStyle(document.documentElement).fontSize === '16px' && innerHeight > 800 ? ['le panneau doit défiler au lieu de tenir à l’écran'] : []);
}"""

# Une étiquette de la carte qui passe sur l'en-tête, même le temps d'un fondu, ou deux étiquettes posées l'une sur l'autre.
LABELS = """() => {
  const all = [...document.querySelectorAll('.etiquettes .etiquette')], look = getComputedStyle;
  const box = (e) => e.getBoundingClientRect(), text = (e) => `« ${e.innerText.replace(/\\s+/g, ' ')} »`;
  const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const head = [...document.querySelectorAll('.haut > *')].map(box);
  const placed = all.filter((e) => e.style.visibility === 'visible');
  return [
    ...all.filter((e) => look(e).visibility === 'visible' && look(e).opacity > 0 && head.some((h) => meet(h, box(e)))).map((e) => `étiquette ${text(e)} sur l’en-tête`),
    ...placed.flatMap((e, i) => placed.slice(i + 1).filter((o) => meet(box(o), box(e))).map((o) => `étiquettes ${text(e)} et ${text(o)} l’une sur l’autre`)),
  ];
}"""


class LiveScreens(Case):
    def city(self, role, light, text=16, **options):
        p = self.phone(service_workers='block', **options)
        # Axe est chargé hors de la page : la politique de sécurité du site refuse tout script ajouté, et c'est voulu.
        p.context.add_init_script(AXE)
        kept = json.dumps({'role': role, 'pace': 14, 'display': 'network', 'light': light})
        p.context.add_init_script(f"localStorage.getItem('robert.reglages') || localStorage.setItem('robert.reglages', {json.dumps(kept)})")
        p.context.add_init_script(f"addEventListener('DOMContentLoaded', () => {{ document.documentElement.style.fontSize = '{text}px' }})")
        # Le contraste se mesure sur une étiquette posée, sans attendre par hasard la fin de son apparition.
        p.context.add_init_script("""addEventListener('DOMContentLoaded', () => {
          const still = new CSSStyleSheet();
          still.replaceSync('.etiquettes .etiquette { transition: none }');
          document.adoptedStyleSheets = [still];
        })""")
        p.page.goto(p.root)
        expect(p.page.locator('.panneau')).to_be_visible(timeout=30_000)
        self.problems, self.name = [], f'{role}-{light}-{text}'
        return p

    def look(self, p, name):
        p.page.wait_for_timeout(700)
        found = p.page.evaluate("""async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }))
          .violations.flatMap((v) => v.nodes.map((n) => `${v.id} : ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`))""")
        self.problems += [f'{name}, {f}' for f in found]
        self.problems += [f'{name}, {f}' for f in p.page.evaluate(GRADIENT)]
        self.problems += [f'{name}, sort de l’écran ou coupé : {f}' for f in p.page.evaluate(OUTSIDE)]
        self.problems += [f'{name}, {f}' for f in p.page.evaluate(LABELS)]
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

    def pillars(self, p, names):
        """Chaque pilier, en haut puis en bas de sa page, et les règles qu'il affiche."""
        rail = p.page.locator('.rail')
        for name, title, method in names:
            rail.get_by_role('button', name=name).click()
            expect(p.page.locator('.defile h1')).to_have_text(title)
            expect(p.page.locator('.defile .mesure, .defile .partie').first).to_be_visible(timeout=30_000)
            self.look(p, name.lower())
            p.page.locator('.defile').evaluate('e => e.scrollTo(0, e.scrollHeight)')
            self.look(p, name.lower() + '-bas')
            if method:
                self.tap(p, method)
                self.look(p, name.lower() + '-regles')
        rail.get_by_role('button').first.click()

    def client(self, light, **options):
        p = self.city('client', light, **options)
        self.pillars(p, [('Green', 'Green', 'Comment c’est calculé'), ('Safe', 'Safe', 'Ce que Safe fait'), ('Rewards', 'Rewards', 'Qui paie')])
        self.tap(p, 'Essayer Green')
        self.look(p, 'essais')
        self.tap(p, 'Fermer')
        self.tap(p, 'Demander de l’aide')
        self.look(p, 'aide')
        self.tap(p, 'Fermer')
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
        self.tap(p, 'Voir le calcul')
        self.look(p, 'bilan-carbone')
        self.tap(p, 'Fermer')
        self.tap(p, 'Terminer')
        self.tap(p, 'Mon espace')
        self.tap(p, 'Mes trajets')
        self.look(p, 'trajets')
        self.done(p)

    def driver(self, light, **options):
        p = self.city('driver', light, **options)
        self.look(p, 'hors-ligne')
        self.pillars(p, [('Life', 'Driver Life', None), ('Score', 'Driver Score', 'Comment il est mesuré'), ('Green', 'Green', None), ('Rewards', 'Rewards', None)])
        p.page.locator('.rail').get_by_role('button', name='Life').click()
        for tab in ('Dépenses', 'Échéances', 'Avantages'):
            p.page.get_by_role('button', name=tab, exact=True).click()
            self.look(p, tab.lower())
        p.page.locator('.rail').get_by_role('button').first.click()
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
        self.tap(p, 'Mon espace')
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
