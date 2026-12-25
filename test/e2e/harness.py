"""Outils communs des essais dans le navigateur : site, serveur, services publics imités, téléphones.

Variables d'environnement :
  ROBERT_BROWSER      chromium (par défaut) ou webkit, le moteur de Safari
  ROBERT_CHROME       chemin d'un Chrome déjà installé
  ROBERT_OUT          dossier des captures
  TEST_DATABASE_URL   serveur PostgreSQL des essais en mode connecté ; absente, ces essais sont ignorés
"""
import base64
import collections
import functools
import http.server
import json
import math
import os
import re
import secrets
import socket
import subprocess
import threading
import time
import unittest
import urllib.parse
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / 'dist' / 'web'
OUT = Path(os.environ.get('ROBERT_OUT', ROOT / 'test' / 'e2e' / 'out'))
BROWSER = os.environ.get('ROBERT_BROWSER', 'chromium')
DATABASE = os.environ.get('TEST_DATABASE_URL')
IPHONE = dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='fr-FR', timezone_id='Europe/Paris', color_scheme='dark')

# --- Services publics imités -------------------------------------------------------------------------------------------

PLACES = [
    ('Gare de Lyon', '75012', 'Paris', 48.84416, 2.37467, 'gare voyageurs'),
    ('Parvis de La Défense', '92800', 'Puteaux', 48.89165, 2.23895, 'place'),
    ("Aéroport d'Orly", '94390', 'Orly', 48.7288, 2.3595, 'aéroport'),
    ('Hôpital Pitié-Salpêtrière', '75013', 'Paris', 48.8389, 2.3624, 'hôpital'),
    ('Place de la Nation', '75012', 'Paris', 48.8484, 2.3959, 'place'),
    ('Rue de Rivoli', '75004', 'Paris', 48.8556, 2.3601, 'rue'),
]


def feature(p):
    name, code, city, lat, lon, kind = p
    return {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [lon, lat]}, 'properties': {'_type': 'poi', 'toponym': name, 'name': [name], 'postcode': [code], 'city': [city], 'category': [kind], 'score': 0.9}}


def route(a, b):
    """Itinéraire plausible : des segments à angles doux, longueur majorée d'un tiers."""
    (lon1, lat1), (lon2, lat2) = a, b
    n, line = 22, []
    for i in range(n + 1):
        t = i / n
        bend = math.sin(t * math.pi) * 0.16 + math.sin(t * math.pi * 3) * 0.05
        line.append([round(lon1 + (lon2 - lon1) * t - (lat2 - lat1) * bend * 1.4, 6), round(lat1 + (lat2 - lat1) * t + (lon2 - lon1) * bend * 0.6, 6)])
    line[0], line[-1] = [lon1, lat1], [lon2, lat2]
    k = math.cos(math.radians(lat1))
    d = sum(math.hypot((q[0] - p[0]) * k, q[1] - p[1]) * 111_320 for p, q in zip(line, line[1:])) * 1.08
    return {'distance': round(d, 1), 'duration': round(d / 1000 / 34 * 3600, 1), 'geometry': {'type': 'LineString', 'coordinates': line}}


def ign(path, q):
    """Réponse de la Géoplateforme, dans la forme relevée sur le vrai service."""
    if path.endswith('/search'):
        words = q['q'].lower().split()
        return {'features': [feature(p) for p in PLACES if all(w in f'{p[0]} {p[2]} {p[1]}'.lower() for w in words)]}
    if path.endswith('/reverse'):
        return {'features': [{'geometry': {'coordinates': [float(q['lon']), float(q['lat'])]}, 'properties': {'_type': 'address', 'label': '10 Rue de Bercy 75012 Paris', 'score': 1}}]}
    at = lambda s: [float(x) for x in s.split(',')]
    return route(at(q['start']), at(q['end']))


# Fond de carte vide mais valide : le moteur de carte démarre et dessine le trajet.
TILES = 'tiles.openfreemap.org'
LAYERS = ('landuse', 'landcover', 'park', 'water', 'aeroway', 'building', 'transportation', 'transportation_name', 'place', 'water_name', 'waterway', 'boundary', 'poi')
PLANET = {'tilejson': '3.0.0', 'tiles': [f'https://{TILES}/essai/{{z}}/{{x}}/{{y}}.pbf'], 'minzoom': 0, 'maxzoom': 14, 'vector_layers': [{'id': n, 'fields': {}} for n in LAYERS]}

WIKI = {'query': {'pages': {'1': {'title': 'Opéra Bastille', 'extract': "L'opéra Bastille est une salle inaugurée en 1989 à Paris.", 'fullurl': 'https://fr.wikipedia.org/wiki/Op%C3%A9ra_Bastille', 'coordinates': [{'lat': 48.8525, 'lon': 2.3699}]}}}}


def split(url):
    u = urllib.parse.urlparse(url)
    return u, {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}


# Données ouvertes de Paris et de l'État, dans la forme documentée par leurs services.
BELIB = {'results': [
    {'adresse_station': '12 Rue d’Essai 75010 Paris', 'statut_pdc': s, 'last_updated': '2026-12-25T00:00:00+00:00', 'coordonneesxy': {'lat': 48.8772, 'lon': 2.3591}}
    for s in ('Disponible', 'Disponible', 'Occupé (en charge)')
]}


def paris(path):
    """Données ouvertes de Paris : les bornes, ou un concert qui se termine dans une heure."""
    if 'que-faire' not in path:
        return BELIB
    at = lambda s: time.strftime('%Y-%m-%dT%H:%M:%S+00:00', time.gmtime(time.time() + s))
    return {'results': [{'id': 1, 'title': 'Concert d’essai', 'address_name': 'Salle bleue', 'lat_lon': {'lat': 48.87, 'lon': 2.35}, 'occurrences': f'{at(-5400)}_{at(3600)}'}]}


DATA = {'opendata.paris.fr': paris, 'data.economie.gouv.fr': lambda _: {'results': []}}


OPEN = {'access-control-allow-origin': '*'}


class Requests(list):
    """Adresses extérieures appelées. `down` simule une panne de tous ces services."""
    down = False


def public_services(context, log):
    """Dans le navigateur, remplace l'IGN, OpenFreeMap et Wikipédia. Toute autre adresse extérieure fait échouer l'essai."""
    def handle(r):
        u, q = split(r.request.url)
        log.append(r.request.url)
        if log.down:
            return r.abort()
        if u.netloc == TILES and u.path.endswith('.pbf'):
            return r.fulfill(status=200, content_type='application/x-protobuf', headers=OPEN, body=b'')
        body = ign(u.path, q) if u.netloc == 'data.geopf.fr' else WIKI if u.netloc == 'fr.wikipedia.org' else PLANET if u.netloc == TILES else DATA[u.netloc](u.path) if u.netloc in DATA else None
        if body is None:
            return r.abort()
        r.fulfill(status=200, content_type='application/json', headers=OPEN, body=json.dumps(body))
    context.route(re.compile(r'^https://'), handle)


# --- Site et serveur ---------------------------------------------------------------------------------------------------

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


class Ign(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        u, q = split(self.path)
        body = json.dumps(ign(u.path, q)).encode()
        self.send_response(200)
        self.send_header('content-type', 'application/json')
        self.send_header('content-length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def background(handler):
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f'http://127.0.0.1:{s.server_port}'


def serve(folder=SITE):
    s, url = background(functools.partial(Quiet, directory=str(folder)))
    return s, url + '/'


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class Server:
    """Un vrai serveur ROBERT, avec sa base neuve."""
    def __init__(self):
        self.name = f'essai_{secrets.token_hex(6)}'
        self._sql(f'CREATE DATABASE {self.name}', DATABASE)
        self.database = urllib.parse.urlparse(DATABASE)._replace(path=f'/{self.name}').geturl()
        self.mock, geo = background(Ign)
        self.base = f'http://127.0.0.1:{free_port()}/'
        self.env = {**os.environ, 'DATABASE_URL': self.database, 'ROBERT_URL': self.base, 'PORT': str(urllib.parse.urlparse(self.base).port), 'ROBERT_SITE': str(SITE), 'ROBERT_GEO_URL': geo, 'ROBERT_LOG': 'warn'}
        self.process = None
        self.start()

    @staticmethod
    def _sql(text, url):
        script = "import pg from 'pg'; const c = new pg.Client({ connectionString: process.argv[1] }); await c.connect(); await c.query(process.argv[2]); await c.end();"
        subprocess.run(['node', '--input-type=module', '-e', script, url, text], cwd=ROOT, check=True)

    def start(self):
        self.process = subprocess.Popen(['node', 'server/main.ts'], cwd=ROOT, env=self.env)
        for _ in range(100):
            try:
                if urllib.request.urlopen(self.base + 'v1/health', timeout=1).status == 200:
                    return
            except OSError:
                time.sleep(0.1)
        raise RuntimeError('le serveur ne répond pas')

    def stop(self):
        self.process.terminate()
        self.process.wait(15)

    def cli(self, *args):
        return subprocess.run(['node', 'server/cli.ts', *args], cwd=ROOT, env=self.env, check=True, capture_output=True, text=True).stdout

    def close(self):
        if self.process.poll() is None:
            self.stop()
        self.mock.shutdown()
        self._sql(f'DROP DATABASE IF EXISTS {self.name} WITH (FORCE)', DATABASE)


# --- Téléphones --------------------------------------------------------------------------------------------------------

def launch(p):
    kind = getattr(p, BROWSER)
    if BROWSER != 'chromium':
        return kind.launch()
    path = os.environ.get('ROBERT_CHROME') or ('/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
    return kind.launch(executable_path=path, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])


# La feuille de partage du téléphone est remplacée par une boîte où l'essai relit ce qui aurait été envoyé.
SHARE = "Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.__partage = d; } });"
IGNORED = ('net::ERR_FAILED', 'Failed to load resource', 'due to access control checks', 'WebGL')


class Phone:
    """Un téléphone : son navigateur, ses données, ses erreurs."""
    def __init__(self, browser, base, direct=True, **options):
        # Avec WebKit, une page gardée hors connexion échappe à l'imitation des services publics : sa mise en cache est coupée là où elle les appelle elle-même.
        if BROWSER == 'webkit' and direct:
            options = {'service_workers': 'block', **options}
        self.context = browser.new_context(**{**IPHONE, **options})
        self.context.add_init_script(SHARE)
        # Agenda, factures et clientèle vivent sur leur propre page ; la carte est la page d'accueil.
        self.requests, self.errors, self.root, self.base = Requests(), [], base, base + 'activite.html'
        self.began, self.journal = time.monotonic(), collections.deque(maxlen=60)
        public_services(self.context, self.requests)
        self.page = self.context.new_page()
        self.page.set_default_timeout(10_000)
        self.page.on('pageerror', lambda e: self.errors.append(f'page : {e}'))
        self.page.on('console', self._console)
        self.page.on('request', lambda r: '/v1/' in r.url and self.note('→', r.method, r.url[len(base):]))
        self.page.on('response', lambda r: '/v1/' in r.url and self.note('←', r.status, r.url[len(base):]))
        self.page.on('requestfailed', lambda r: self.note('échec', r.url[:120], r.failure))

    def note(self, *words):
        self.journal.append(f'{time.monotonic() - self.began:7.2f} s  ' + ' '.join(str(w) for w in words))

    def report(self):
        """Ce qu'il faut pour comprendre un échec survenu sur une autre machine."""
        state = self.page.evaluate("""async () => {
          let frames = 0;
          const count = () => { frames++; requestAnimationFrame(count); };
          requestAnimationFrame(count);
          await new Promise((r) => setTimeout(r, 1000));
          return `${location.href.slice(0, 120)}, ${document.visibilityState}, ${frames} images par seconde`;
        }""")
        return '\n'.join([state, *self.journal])

    def _console(self, m):
        self.note('console', m.type, m.text[:200])
        if m.type == 'error' and not any(x in m.text for x in IGNORED):
            self.errors.append(f'console : {m.text}')

    def open(self, hash=''):
        self.page.goto(self.base + (f'#/{hash}' if hash else ''))
        self.page.locator('main').first.wait_for()
        return self

    def go(self, hash):
        self.page.evaluate('h => { location.hash = h }', f'#/{hash}')
        self.page.wait_for_timeout(250)
        return self

    def at(self, pattern, timeout=8000):
        """Attend un écran, désigné par le début de son adresse."""
        self.page.wait_for_url(re.compile(re.escape(self.base) + '#/' + pattern), timeout=timeout)
        return self

    def button(self, name, exact=False):
        rx = re.compile(('^' if exact else '') + re.escape(name) + ('$' if exact else ''), re.I)
        scope = self.page.locator('dialog[open]').last if self.page.locator('dialog[open]').count() else self.page
        return scope.get_by_role('button', name=rx).or_(scope.get_by_role('link', name=rx))

    def tap(self, name, exact=False, nth=0):
        self.button(name, exact).nth(nth).click()
        return self

    def first_ride(self):
        """Ouvre la première course de l'agenda, aujourd'hui ou demain : le soir, la course fictive passe au lendemain."""
        ride = self.page.locator('a[href^="#/course/"]')
        self.page.locator('.jour').first.wait_for()
        self.page.wait_for_timeout(500)
        if not ride.count():
            self.page.locator('.jour[aria-current] + .jour').click()
        ride.first.click()
        return self.at('course/')

    def sheet(self, title):
        """Attend l'ouverture d'une feuille et la renvoie."""
        s = self.page.get_by_role('dialog', name=title)
        s.wait_for()
        return s

    def confirm(self, name):
        """Répond à la question posée par une feuille."""
        self.page.locator('dialog[open]').get_by_role('button', name=re.compile(f'^{re.escape(name)}$')).click()
        return self

    def fill(self, label, value):
        scope = self.page.locator('dialog[open]').last if self.page.locator('dialog[open]').count() else self.page
        scope.get_by_label(label, exact=True).first.fill(value)
        return self

    def see(self, text, timeout=8000):
        expect(self.page.get_by_text(text).first).to_be_visible(timeout=timeout)
        return self

    def shared(self):
        """Dernier texte confié à la feuille de partage."""
        self.page.wait_for_function('window.__partage')
        return self.page.evaluate('(() => { const d = window.__partage; window.__partage = null; return d; })()')

    def pick(self, step, words, name):
        """Remplit une étape du ruban par une recherche d'adresse."""
        self.tap(step)
        self.page.get_by_role('searchbox').fill(words)
        self.page.locator('dialog[open]').get_by_role('button', name=re.compile(re.escape(name))).first.click()
        return self

    def photo(self, take):
        """Pour prendre une photo, Playwright ajoute un style que la politique de sécurité du site refuse dans WebKit. Ce refus-là est voulu."""
        before = len(self.errors)
        result = take()
        self.page.wait_for_timeout(50)
        self.errors[before:] = [e for e in self.errors[before:] if 'Refused to apply a stylesheet' not in e]
        return result

    def shot(self, name, full=False):
        OUT.mkdir(parents=True, exist_ok=True)
        self.page.wait_for_timeout(450)
        self.photo(lambda: self.page.screenshot(path=str(OUT / f'{name}.png'), full_page=full))
        return self


# Part de l'image occupée par les couleurs chaudes du trajet. Lue sur la capture : c'est ce que la personne voit, pas ce qui est calculé.
WARM = """async (png) => {
  const image = new Image();
  image.src = `data:image/png;base64,${png}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [image.width, image.height];
  const c = canvas.getContext('2d');
  c.drawImage(image, 0, 0);
  const { data } = c.getImageData(0, 0, image.width, image.height);
  let warm = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 225 && data[i + 1] < 185 && data[i] - data[i + 1] > 60) warm++;
  return (100 * warm) / (data.length / 4);
}"""


def route_seen(page):
    """Pourcentage de la carte couvert par le trajet, une fois le fond de carte affiché."""
    page.wait_for_timeout(1_500)
    png = base64.b64encode(page.locator('.carte').first.screenshot()).decode()
    reader = page.context.browser.new_page()
    try:
        return reader.evaluate(WARM, png)
    finally:
        reader.close()


# Une feuille ne coupe son contenu que si elle occupe déjà toute la hauteur permise.
CUT = """() => {
  const d = [...document.querySelectorAll('dialog[open]')].at(-1), c = d?.querySelector('.contenu');
  if (!c) return '';
  const hidden = c.scrollHeight - c.clientHeight, above = d.getBoundingClientRect().top;
  return hidden > 1 && above > 100 ? `la feuille cache ${hidden} px alors qu'il reste ${Math.round(above)} px au-dessus d'elle` : '';
}"""


class Case(unittest.TestCase):
    """Base des essais : un navigateur partagé, et aucune erreur tolérée dans les pages."""
    @classmethod
    def setUpClass(cls):
        cls._play = sync_playwright().start()
        cls.addClassCleanup(cls._play.stop)
        cls.browser = launch(cls._play)
        cls.addClassCleanup(cls.browser.close)
        cls.site, cls.base = serve()
        cls.addClassCleanup(cls.site.shutdown)

    def run(self, result=None):
        self.phones, self.result = [], result
        return super().run(result)

    def phone(self, base=None, **options):
        p = Phone(self.browser, base or self.base, direct=base is None, **options)
        self.phones.append(p)

        def end():
            if p.errors or any(t is self for t, _ in self.result.errors + self.result.failures):
                print(f'\n--- Téléphone {len(self.phones)} : {p.report()}', flush=True)
                p.shot(f'echec-{self._testMethodName}-{len(self.phones)}')
            self.phones.remove(p)
            p.context.close()
            self.assertEqual(p.errors, [])
        self.addCleanup(end)
        return p
