"""
Ouvre un trajet sur la vraie carte, avec les vrais services publics, dans Chromium et dans WebKit, le moteur de Safari.
    npm run build && python test/live/carte.py build/carte
Une carte absente, ou sans le trajet, fait échouer le contrôle. La capture montre ce qu'une personne aurait vu.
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
        flags = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] if name == 'chromium' else []
        browser = getattr(playwright, name).launch(args=flags)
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
        browser.close()
server.shutdown()
sys.exit(1 if missing else 0)
