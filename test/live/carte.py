"""
Ouvre l'accueil et un trajet sur la vraie carte, avec les vrais services publics, dans Chromium et dans WebKit, le moteur de Safari.
    npm run build && python test/live/carte.py build/carte
Une carte absente, ou sans le trajet, fait échouer le contrôle. Les captures montrent ce qu'une personne aurait vu.
"""

import functools
import http.server
import sys
import threading
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'test/e2e'))
from harness import route_seen  # noqa: E402
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'build/carte')
OUT.mkdir(parents=True, exist_ok=True)


class Site(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Site, directory=ROOT / 'dist/web'))
threading.Thread(target=server.serve_forever, daemon=True).start()
missing = []
with sync_playwright() as playwright:
    for name in ('chromium', 'webkit'):
        # Les machines de GitHub n'ont pas de carte graphique : Chromium dessine alors avec le processeur.
        # Il faut la version complète du navigateur : la version réduite, prise par défaut, ne rend jamais l'image d'une carte qui bouge.
        full = {'channel': 'chromium', 'args': ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']}
        browser = getattr(playwright, name).launch(**(full if name == 'chromium' else {}))
        page = browser.new_page(viewport={'width': 402, 'height': 874}, device_scale_factor=2, locale='fr-FR')
        page.goto(f'http://localhost:{server.server_port}/activite.html')
        page.get_by_role('button', name='Essai avec données fictives').click()
        page.locator('a.course').first.click(timeout=90_000)
        try:
            expect(page.locator('.fond-de-carte[data-pret=oui]')).to_be_visible(timeout=60_000)
            # Les dernières tuiles arrivent après la première image.
            page.wait_for_timeout(6_000)
            seen = route_seen(page)
            print(f'{name} {browser.version} : carte affichée, trajet sur {seen:.1f} % de la carte')
            if seen < 0.5:
                missing.append(name)
        except AssertionError:
            missing.append(name)
            print(f'{name} {browser.version} : carte absente')
        page.evaluate("document.querySelector('.messages')?.remove()")
        page.screenshot(path=OUT / f'{name}.png')
        page.close()

        # La carte vivante : de vraies tuiles sous la ville de simulation, de jour comme de nuit, puis à bord d'une voiture.
        for light in ('nuit', 'jour'):
            page = browser.new_page(viewport={'width': 402, 'height': 874}, device_scale_factor=2, locale='fr-FR')
            page.add_init_script(f"localStorage.setItem('robert.reglages', JSON.stringify({{ role: 'client', pace: 14, light: '{light}' }}))")
            page.goto(f'http://localhost:{server.server_port}/')
            try:
                expect(page.locator('.ville[data-fond=tuiles]')).to_be_visible(timeout=60_000)
                page.wait_for_timeout(8_000)
                page.screenshot(path=OUT / f'{name}-{light}-accueil.png')
                page.get_by_role('button', name='Place d’Italie').click()
                expect(page.locator('.offre').first).to_be_visible(timeout=30_000)
                page.wait_for_timeout(5_000)
                page.screenshot(path=OUT / f'{name}-{light}-propositions.png')
                print(f'{name} {browser.version} : carte vivante de {light}, fond en ligne affiché')
            except AssertionError:
                missing.append(f'{name}-{light}')
                page.screenshot(path=OUT / f'{name}-{light}-echec.png')
                print(f"{name} {browser.version} : carte vivante de {light}, fond « {page.locator('.ville').get_attribute('data-fond')} »")
            page.close()
        browser.close()
server.shutdown()
sys.exit(1 if missing else 0)
