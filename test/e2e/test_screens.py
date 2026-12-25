"""Tous les écrans, dans les deux thèmes : accessibilité (WCAG 2.2 A et AA), débordement, erreurs. Les captures servent à la revue visuelle."""
import re

from harness import CUT, ROOT, Case

AXE = (ROOT / 'node_modules' / 'axe-core' / 'axe.min.js').read_text()
# Axe ne juge pas un texte posé sur un dégradé. Ici, le contraste se mesure contre les couleurs qui passent vraiment sous les lettres.
GRADIENT = r"""() => {
  const read = (c) => { const v = c.match(/[\d.]+/g).map(Number); return { rgb: v.slice(0, 3), a: v[3] ?? 1 }; };
  const lum = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const stops = (image) => {
    const list = [...image.matchAll(/(rgba?\([^)]+\))(?:\s+([\d.]+)(%|px))?/g)].map((m) => ({ ...read(m[1]), at: m[3] === '%' ? Number(m[2]) / 100 : null }));
    list.forEach((s, i) => { if (s.at === null) s.at = i ? (i === list.length - 1 ? 1 : null) : 0; });
    list.forEach((s, i) => { if (s.at === null) { const j = list.findIndex((t, n) => n > i && t.at !== null); s.at = list[i - 1].at + (list[j].at - list[i - 1].at) / (j - i + 1); } });
    return list;
  };
  const found = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode, el = node.parentElement;
    if (!node.data.trim() || el.closest('script, style, noscript, [aria-disabled=true], [disabled], [aria-busy=true], .sr, .visage')) continue; // La lettre d'un visage repose sur un disque sombre, le dégradé n'est que son anneau.
    const look = getComputedStyle(el), range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (!box.width || look.visibility !== 'visible' || box.bottom < 0 || box.top > innerHeight) continue;
    let under = el, seen = 1;
    while (under && under !== document.body) {
      const s = getComputedStyle(under);
      seen *= Number(s.opacity);
      if (s.backgroundImage.includes('gradient')) break;
      if (read(s.backgroundColor).a > 0.95) { under = null; break; }
      under = under.parentElement;
    }
    if (!under || under === document.body || !seen) continue;
    const image = getComputedStyle(under).backgroundImage, list = stops(image), host = under.getBoundingClientRect();
    if (list.some((s) => s.a < 0.95)) continue;
    const flat = image.includes('repeating') || !/^linear-gradient\(90deg/.test(image);
    const at = (x) => { const k = Math.max(0, Math.min(1, (x - host.left) / host.width)); const j = Math.max(1, list.findIndex((s) => s.at >= k)); const [a, b] = [list[j - 1], list[j]]; return mix(a.rgb, b.rgb, (k - a.at) / Math.max(1e-6, b.at - a.at)); };
    const back = flat ? list.map((s) => s.rgb) : [0, 0.25, 0.5, 0.75, 1].map((k) => at(box.left + box.width * k));
    const ink = read(look.color), size = parseFloat(look.fontSize), big = size >= 24 || (size >= 18.66 && Number(look.fontWeight) >= 700);
    const low = Math.min(...back.map((c) => ratio(mix(c, ink.rgb, ink.a * seen), c)));
    if (low < (big ? 3 : 4.5)) found.push(`contraste ${low.toFixed(1)} sur un dégradé : « ${node.data.trim().slice(0, 40)} » (${el.className || el.tagName} dans ${under.className})`);
  }
  return [...new Set(found)];
}"""
WIDE = 'document.documentElement.scrollWidth - document.documentElement.clientWidth'
# Éléments qui sortent de l'écran, ou boutons dont le texte est coupé. Les rangées qui défilent exprès et la carte sont mises à part.
OUTSIDE = """() => {
  const width = document.documentElement.clientWidth, scope = document.querySelector('dialog[open]') ?? document.querySelector('main');
  const beyond = (e) => e.getBoundingClientRect().width && e.getBoundingClientRect().right > width + 1;
  const out = [...scope.querySelectorAll('*')].filter((e) => beyond(e) && !e.closest('.jours, .carte, svg') && ![...e.children].some(beyond));
  const cut = [...scope.querySelectorAll('button, a')].filter((e) => !e.closest('.tete') && e.scrollWidth > e.clientWidth + 3);
  return [...out, ...cut].map((e) => `${e.tagName} ${e.className} « ${(e.innerText ?? '').slice(0, 30)} »`);
}"""


class Screens(Case):
    def check(self, p, name, full=True):
        p.page.wait_for_timeout(350)
        found = p.page.evaluate("""async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }))
          .violations.flatMap((v) => v.nodes.map((n) => `${v.id} : ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`))""")
        for f in found:
            self.problems.append(f'{name}, {f}')
        self.problems += [f'{name}, {f}' for f in p.page.evaluate(GRADIENT)]
        cut = p.page.evaluate(CUT)
        if cut:
            self.problems.append(f'{name}, {cut}')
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
        p.first_ride().page.wait_for_timeout(700)
        self.check(p, f'{t}-44-course')
        p.go('ma-page').tap('Voir ce que voit le client').at('c/').see('Réserver avec')
        self.check(p, f'{t}-45-page-publique')
        p.go('pilotage').see('Test terrain')
        self.check(p, f'{t}-50-pilotage')
        p.page.locator('a[href^="#/pilotage/chauffeur/"]').first.click()
        p.see('Pièces')
        self.check(p, f'{t}-51-dossier-verifie')
        p.go('essai').see('Banc d’essai').page.locator('button.ligne', has_text='Hôtel des Rives').first.click()
        p.page.wait_for_timeout(300)
        p.go('avantages').see('Les trajets de l’entreprise').page.get_by_role('radio', name='Cette année').click()
        p.see('de CO₂e estimés').see('Par énergie')
        self.check(p, f'{t}-55-bilan-entreprise')
        p.go('adresse-inconnue')
        self.check(p, f'{t}-60-introuvable')
        problems = sorted(set(self.problems))
        self.assertEqual(len(problems), 0, '\n' + '\n'.join(problems))

    def sweep(self, width, text):
        """Parcourt les écrans avec une largeur et une taille de texte données. Rien ne doit déborder ni être coupé."""
        problems = []
        p = self.phone(viewport={'width': width, 'height': 700})

        def enlarge():
            # Même chemin qu'un retour dans l'application après un changement dans les réglages du téléphone.
            p.page.evaluate("""size => { document.documentElement.style.fontSize = `${size}px`; document.dispatchEvent(new Event('visibilitychange')); }""", text)

        def look(name):
            p.page.wait_for_timeout(350)
            extra = p.page.evaluate(WIDE)
            found = p.page.evaluate(OUTSIDE)
            if extra > 0 or found:
                problems.append(f'{name}, {extra} px en trop : {found[:4]}')
                p.shot(f'{width}-{text}-{name}')

        p.open()
        enlarge()
        look('accueil')
        p.go('inscription/client')
        look('inscription')
        p.open()
        enlarge()
        p.tap('Essai avec données fictives').at('trajets', timeout=40_000)
        look('trajets')
        p.page.locator('a.course').first.click()
        p.at('trajet/')
        look('trajet')
        p.go('reserver')
        p.page.locator('.habitude').first.click()
        p.see('Prix ferme')
        look('reserver')
        for opening, name in (('Voir le calcul', 'calcul'), ('Départ', 'adresse'), ('Quand', 'heure'), ('Avec', 'chauffeur')):
            p.tap(opening)
            look(name)
            p.tap('Fermer')
        for hash in ('avantages', 'notifications', 'compte', 'essai'):
            p.go(hash)
            look(hash)
        p.page.locator('button.ligne', has_text='Karim').first.click()
        p.at('agenda')
        look('agenda')
        for hash in ('demandes', 'revenus', 'factures', 'clientele', 'dossier', 'ma-page', 'tarif', 'horaires', 'confreres', 'pilotage'):
            p.go(hash)
            look(hash)
        p.go('agenda')
        p.first_ride()
        look('course')
        p.go('essai').see('Banc d’essai').page.locator('button.ligne', has_text='Hôtel des Rives').first.click()
        p.page.wait_for_timeout(300)
        p.go('avantages').see('Les trajets de l’entreprise').page.get_by_role('radio', name='Cette année').click()
        p.see('Par énergie')
        look('bilan-entreprise')
        self.assertEqual(problems, [])

    def test_text_twice_as_large(self):
        self.sweep(390, 32)

    def test_smallest_phone(self):
        self.sweep(320, 16)

    def test_night(self):
        self.visit('nuit')

    def test_day(self):
        self.visit('jour')
