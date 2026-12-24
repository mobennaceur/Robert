"""Mise à jour : un téléphone garde l'application pour l'ouvrir sans réseau. Il ne doit pas rester sur l'ancienne version."""
import os
import re
import shutil
import tempfile
import time
from pathlib import Path

from harness import IPHONE, SITE, Case, expect, serve

# Une page d'avant : elle garde l'application dans le téléphone et ne connaît pas la question posée par la version suivante.
ANCIENT = '<!doctype html><meta charset="utf-8"><title>Avant</title><p id="avant">Version précédente</p><script src="avant.js"></script>'


class Update(Case):
    def setUp(self):
        super().setUp()
        self.folder, self.rank = Path(tempfile.mkdtemp()), 0
        self.server, self.url = serve(self.folder)
        # Pas d'imitation des services publics ici : la page passe par le service qui la garde, et la carte sait s'en passer.
        self.context = self.browser.new_context(**IPHONE)
        self.addCleanup(self.context.close)
        self.addCleanup(self.server.shutdown)
        self.addCleanup(lambda: shutil.rmtree(self.folder, ignore_errors=True))

    def publish(self, key, page=None):
        """Dépose une publication dans le dossier servi. La clé change comme elle change avec le contenu."""
        shutil.rmtree(self.folder, ignore_errors=True)
        shutil.copytree(SITE, self.folder)
        worker = self.folder / 'sw.js'
        worker.write_text(re.sub(r"const KEY = '[^']+'", f"const KEY = 'robert-{key}'", worker.read_text()))
        if page:
            (self.folder / 'index.html').write_text(page)
            # Le navigateur cherche lui-même une nouvelle version quelques secondes après l'ouverture. L'essai n'attend pas son bon vouloir.
            (self.folder / 'avant.js').write_text("navigator.serviceWorker.register('sw.js').then((r) => r.update())")
        # Le serveur d'essai répond « inchangé » à deux publications faites dans la même seconde : chacune reçoit sa minute.
        self.rank += 1
        for file in self.folder.rglob('*'):
            os.utime(file, (time.time() + 60 * self.rank,) * 2)

    def open(self):
        page = self.context.new_page()
        page.set_default_timeout(20_000)
        page.goto(self.url)
        return page

    def kept(self, page, key):
        page.wait_for_function(f"async () => (await caches.keys()).join() === 'robert-{key}' && !!navigator.serviceWorker.controller", timeout=30_000)

    def test_an_old_page_opens_again_by_itself(self):
        self.publish('avant', ANCIENT)
        page = self.open()
        self.kept(page, 'avant')
        page.close()
        self.publish('maintenant')
        page = self.open()
        expect(page.locator('.panneau')).to_be_visible(timeout=40_000)
        self.assertEqual(page.url, self.url)

    def test_a_busy_page_waits(self):
        self.publish('maintenant')
        page = self.open()
        expect(page.locator('.panneau')).to_be_visible(timeout=40_000)
        self.kept(page, 'maintenant')
        page.get_by_role('button', name='Mon espace').first.click()
        page.evaluate('window.meme = true')
        self.publish('ensuite')
        page.evaluate('navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => 0)')
        self.kept(page, 'ensuite')
        page.wait_for_timeout(3_000)
        self.assertTrue(page.evaluate('window.meme'), 'un panneau ouvert ne se ferme pas sous les doigts')
        page.get_by_role('button', name='Fermer').first.click()
        page.wait_for_function('() => !window.meme', timeout=15_000)
        expect(page.locator('.panneau')).to_be_visible(timeout=40_000)
