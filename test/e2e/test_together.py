"""Plusieurs vrais téléphones sur la même carte : avec le serveur, puis dans un salon sans serveur."""
import json
import re
import subprocess
import unittest
import urllib.request

from harness import DATABASE, ROOT, Case, Server, expect

NORD = (48.8809, 2.3553)
EST = (48.8765, 2.3585)
CAR = {'model': 'Renault Mégane', 'color': 'bleue', 'plate': 'AB-123-CD', 'electric': True, 'seats': 4}


class Together(Case):
    def person(self, role, at, base=None, kept=None):
        """Un téléphone localisé quelque part, dont la personne a accepté la localisation."""
        p = self.phone(base, service_workers='block', geolocation={'latitude': at[0], 'longitude': at[1]}, permissions=['geolocation'])
        store = {'reglages': json.dumps({'role': role, 'light': 'nuit'}), **(kept or {})}
        lines = ''.join(f"localStorage.getItem('robert.{k}') || localStorage.setItem('robert.{k}', {json.dumps(v)});" for k, v in store.items())
        p.context.add_init_script(lines)
        p.place = at
        return p

    def move(self, p, to, steps=6):
        """Avance à une vitesse de voiture : le monde refuse un saut impossible."""
        a = p.place
        for k in range(1, steps + 1):
            p.context.set_geolocation({'latitude': a[0] + (to[0] - a[0]) * k / steps, 'longitude': a[1] + (to[1] - a[1]) * k / steps})
            p.page.wait_for_timeout(2_200)
        p.place = to

    def panel(self, p, name, timeout=20_000):
        expect(p.page.locator(f'.panneau[aria-label="{name}"]')).to_be_visible(timeout=timeout)

    def tap(self, p, name):
        p.page.get_by_role('button', name=name).first.click()

    def ride(self, client, driver, driver_name):
        """Une course entière, chaque téléphone faisant sa part."""
        self.tap(driver, 'Me mettre en ligne')
        self.panel(driver, 'Autour de moi')
        self.tap(client, 'Où allez-vous')
        client.page.get_by_label('Arrivée').fill('gare de lyon')
        client.page.locator('.resultats').get_by_text('Gare de Lyon').first.click()
        self.tap(client, f'Monter avec {driver_name}')
        self.panel(client, 'Demande envoyée')
        self.panel(driver, 'Demande')
        # Le chauffeur connaît la destination et le gain. Pas l'adresse du client.
        seen = driver.page.locator('.panneau').inner_text()
        self.assertIn('Gare de Lyon', seen)
        self.assertNotIn('Rue de Bercy', seen)
        driver.page.locator('.panneau .agir:not([aria-disabled=true])').click()
        self.panel(client, 'Votre chauffeur arrive')
        self.panel(driver, 'En route vers votre client')
        self.move(driver, client.place)
        for p in (client, driver):
            expect(p.page.get_by_role('dialog', name='Signal de rencontre')).to_be_visible(timeout=20_000)
        pattern = lambda p: p.page.locator('.signal .fond').inner_html()
        self.assertEqual(pattern(client), pattern(driver), 'les deux téléphones montrent le même signal')
        client.page.get_by_role('dialog').get_by_role('button', name='Je suis à bord').click()
        self.panel(driver, 'Client à bord')
        self.panel(client, 'À bord')
        self.tap(driver, 'Terminer la course')
        self.panel(client, 'Arrivée')
        self.panel(driver, 'Votre client rentre')
        self.tap(client, 'Je suis à l’intérieur')
        self.panel(driver, 'Course terminée')
        self.panel(client, 'Course terminée')

    @unittest.skipUnless(DATABASE, 'TEST_DATABASE_URL absente')
    def test_two_accounts_on_a_real_server(self):
        server = Server()
        self.addCleanup(server.close)

        def api(method, path, token=None, body=None):
            r = urllib.request.Request(server.base + path[1:], method=method, data=json.dumps(body).encode() if body is not None else None, headers={'content-type': 'application/json', **({'authorization': f'Bearer {token}'} if token else {})})
            return json.load(urllib.request.urlopen(r))
        sign = lambda first, kind, n: api('POST', '/v1/accounts', None, {'kind': kind, 'firstName': first, 'lastName': 'Essai', 'email': f'{first.lower()}@exemple.fr', 'phone': f'061234567{n}', 'password': 'un-long-secret', 'device': 'essai'})
        camille, nadia = sign('Camille', 'person', 1), sign('Nadia', 'driver', 2)
        api('GET', '/v1/driver', nadia['token'])
        api('PUT', '/v1/driver', nadia['token'], {'legalName': 'Nadia Transport', 'siren': '732829320', 'vtcCard': '1', 'registryNumber': 'EVTC1', 'address': '10 rue de Bercy', 'base': {'label': 'Ivry-sur-Seine', 'lat': 48.8157, 'lon': 2.3846}})
        api('PUT', '/v1/driver/vehicle', nadia['token'], {'make': 'Renault', 'model': 'Mégane', 'color': 'Bleue', 'plate': 'AB123CD', 'energy': 'electric', 'seats': 4, 'bags': 3})
        for d in api('GET', '/v1/driver', nadia['token'])['documents']:
            api('PUT', f"/v1/driver/documents/{d['kind']}", nadia['token'], {'number': 'A1', 'expiresOn': '2099-01-01'})
        server._sql("UPDATE \"document\" SET \"status\" = 'accepted'", server.database)
        server._sql("UPDATE \"driver\" SET \"status\" = 'verified'", server.database)

        c = self.person('client', EST, server.base, {'token': camille['token'], 'account': camille['accountId']})
        d = self.person('driver', NORD, server.base, {'token': nadia['token'], 'account': nadia['accountId'], 'space': 'driver'})
        for p in (c, d):
            p.page.goto(p.root)
        self.panel(c, 'Destination')
        self.panel(d, 'Hors ligne')
        expect(c.page.locator('.monde')).to_have_count(0)
        self.ride(c, d, 'Nadia')
        # La course figure dans les trajets du client et dans les revenus du chauffeur.
        c.page.goto(c.root + 'activite.html#/trajets')
        expect(c.page.locator('body')).to_contain_text('Gare de Lyon')
        d.page.goto(d.root + 'activite.html#/revenus')
        expect(d.page.locator('body')).to_contain_text('€')

    def test_without_an_account_the_map_says_what_to_do(self):
        if not DATABASE:
            self.skipTest('TEST_DATABASE_URL absente')
        server = Server()
        self.addCleanup(server.close)
        p = self.person('client', EST, server.base)
        p.page.goto(p.root)
        self.panel(p, 'Accès')
        self.tap(p, 'Voir la simulation')
        self.panel(p, 'Destination')
        expect(p.page.locator('.monde')).to_have_text('Simulation')

    def test_friends_in_a_room_without_server(self):
        relay = subprocess.Popen(['node', 'test/relay.ts'], cwd=ROOT, stdout=subprocess.PIPE, text=True)
        self.addCleanup(relay.wait)
        self.addCleanup(relay.terminate)
        url = relay.stdout.readline().strip()
        kept = {'relais': url}
        host = self.person('client', EST, None, kept)
        host.page.goto(host.root)
        self.tap(host, 'Simulation')
        self.tap(host, 'Essayer avec de vrais téléphones')
        host.page.get_by_label('Votre prénom').fill('Camille')
        self.tap(host, 'Ouvrir un salon')
        expect(host.page.get_by_role('img', name='Code d’invitation')).to_be_visible(timeout=20_000)
        self.tap(host, 'Envoyer le lien')
        link = host.shared()['url']
        self.assertRegex(link, r'#/salon/[\w-]{16}\.[\w-]+\.[\w-]{87}$')

        guest = self.person('client', NORD, None, {**kept, 'moi': json.dumps({'car': CAR})})
        guest.page.goto(link)
        self.panel(guest, 'Invitation')
        guest.page.get_by_label('Votre prénom').fill('Karim')
        self.tap(guest, 'Chauffeur')
        self.tap(guest, 'Entrer')
        self.panel(guest, 'Hors ligne')
        expect(host.page.locator('.monde')).to_have_text('Essai à 2')
        self.tap(host, 'Fermer')
        self.panel(host, 'Destination')
        self.ride(host, guest, 'Karim')

        # Un invité qui rouvre la page retrouve sa place sans se présenter à nouveau.
        self.tap(guest, 'Continuer')
        self.panel(guest, 'Autour de moi')
        guest.page.reload()
        self.panel(guest, 'Autour de moi', timeout=30_000)


if __name__ == '__main__':
    unittest.main()
