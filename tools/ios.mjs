/* Place l'application construite dans le projet Xcode. La ligne de commande de Capacitor n'est pas utilisée : elle apporte une dépendance vulnérable. */
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

process.chdir(new URL('..', import.meta.url).pathname);
const app = 'ios/App/App';
rmSync(`${app}/public`, { recursive: true, force: true });
cpSync('dist/ios', `${app}/public`, { recursive: true });

const config = JSON.parse(readFileSync('capacitor.config.json', 'utf8'));
const name = /export const NAME = '([^']+)'/.exec(readFileSync('core/name.ts', 'utf8'))[1];
writeFileSync(`${app}/capacitor.config.json`, JSON.stringify({ ...config, appName: name, packageClassList: [] }, null, 2));
const info = `${app}/Info.plist`;
writeFileSync(info, readFileSync(info, 'utf8').replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*/, `$1${name}`));
// Le projet attend ce fichier, même sans module Cordova.
writeFileSync(
  `${app}/config.xml`,
  '<?xml version="1.0" encoding="UTF-8"?>\n<widget version="1.0.0" xmlns="http://www.w3.org/ns/widgets"><access origin="*" /></widget>\n',
);

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const project = 'ios/App/App.xcodeproj/project.pbxproj';
const text = readFileSync(project, 'utf8');
writeFileSync(
  project,
  text
    .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`)
    .replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${config.appId};`),
);
console.log(`Projet Xcode à jour : ${config.appId} ${version}`);
