"""Outils communs des essais navigateur : serveur local, services publics imités, aides de saisie."""
import functools, http.server, json, math, os, re, threading, urllib.parse
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / 'dist' / 'web'
OUT = Path(os.environ.get('ROBERT_OUT', ROOT / 'test' / 'e2e' / 'out'))
BROWSER = os.environ.get('ROBERT_BROWSER', 'chromium')
IPHONE = dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=BROWSER != 'firefox', has_touch=True, locale='fr-FR', timezone_id='Europe/Paris', color_scheme='dark')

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


def public_services(context, log=None):
    """Remplace l'IGN, OpenFreeMap et Wikipédia : les essais ne dépendent d'aucun réseau."""
    def handle(r):
        u = urllib.parse.urlparse(r.request.url)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        if log is not None:
            log.append(r.request.url)
        send = lambda body: r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(body))
        if u.netloc == 'data.geopf.fr':
            if u.path.endswith('/search'):
                words = q['q'].lower()
                return send({'features': [feature(p) for p in PLACES if all(w in f'{p[0]} {p[2]} {p[1]}'.lower() for w in words.split())]})
            if u.path.endswith('/reverse'):
                return send({'features': [{'geometry': {'coordinates': [float(q['lon']), float(q['lat'])]}, 'properties': {'_type': 'address', 'label': '10 Rue de Bercy 75012 Paris', 'score': 1}}]})
            at = lambda s: [float(x) for x in s.split(',')]
            return send(route(at(q['start']), at(q['end'])))
        if u.netloc == 'fr.wikipedia.org':
            return send({'query': {'pages': {'1': {'title': 'Opéra Bastille', 'extract': "L'opéra Bastille est une salle inaugurée en 1989 à Paris.", 'fullurl': 'https://fr.wikipedia.org/wiki/Op%C3%A9ra_Bastille', 'coordinates': [{'lat': 48.8525, 'lon': 2.3699}]}}}})
        return r.abort()
    for host in ('data.geopf.fr', 'tiles.openfreemap.org', 'fr.wikipedia.org', 'upload.wikimedia.org'):
        context.route(f'https://{host}/**', handle)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def serve(folder=SITE):
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(folder)))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f'http://127.0.0.1:{s.server_port}/'


def launch(p):
    kind = getattr(p, BROWSER)
    if BROWSER != 'chromium':
        return kind.launch()
    path = os.environ.get('ROBERT_CHROME') or ('/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
    return kind.launch(executable_path=path, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])


class Phone:
    """Un téléphone : son navigateur, ses données, ses erreurs."""
    def __init__(self, browser, base, **options):
        self.context = browser.new_context(**{**IPHONE, **options})
        self.requests = []
        public_services(self.context, self.requests)
        self.errors = []
        self.base = base
        self.page = self.context.new_page()
        self.page.on('pageerror', lambda e: self.errors.append(f'page : {e}'))
        self.page.on('console', lambda m: self.errors.append(f'console : {m.text}') if m.type == 'error' and 'net::ERR_FAILED' not in m.text and 'Failed to load resource' not in m.text else None)

    def open(self, hash=''):
        self.page.goto(self.base + (f'#/{hash}' if hash else ''))
        self.page.locator('main').first.wait_for()
        return self

    def go(self, hash):
        self.page.evaluate('h => { location.hash = h }', f'#/{hash}')
        self.page.wait_for_timeout(250)
        return self

    def tap(self, name, exact=False, nth=0):
        rx = name if hasattr(name, 'search') else (name if exact else re.compile(re.escape(name), re.I))
        self.page.get_by_role('button', name=rx, exact=exact if isinstance(rx, str) else None).or_(self.page.get_by_role('link', name=rx, exact=exact if isinstance(rx, str) else None)).nth(nth).click()
        return self

    def fill(self, label, value, nth=0):
        self.page.get_by_label(label, exact=True).nth(nth).fill(value)
        return self

    def see(self, text, timeout=6000):
        expect(self.page.get_by_text(text).first).to_be_visible(timeout=timeout)
        return self

    def shot(self, name, full=False):
        OUT.mkdir(parents=True, exist_ok=True)
        self.page.wait_for_timeout(450)
        self.page.screenshot(path=str(OUT / f'{name}.png'), full_page=full)
        return self
