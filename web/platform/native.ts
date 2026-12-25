import { signal } from '@preact/signals';
import type { Point } from '../../core/domain/geo.ts';

/** Capacités du téléphone, avec un repli quand l'une d'elles manque. */

export const installed = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as any).standalone === true ||
  document.documentElement.dataset.app === 'ios';
/** Site public. Les pages de l'application installée depuis l'App Store viennent du téléphone : un lien à envoyer part donc du site. */
export const PUBLIC_SITE = 'https://mobennaceur.github.io/Robert/';
export const publicPage = (name: string, site?: string) =>
  new URL(name, site ?? (location.protocol.startsWith('http') ? document.baseURI : PUBLIC_SITE)).href;
/** Un navigateur de bureau ou Android peut proposer lui-même l'installation. */
let offer: any = null;
export const installable = signal(false);
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  offer = e;
  installable.value = true;
});
export async function install() {
  await offer?.prompt();
  offer = null;
  installable.value = false;
}
export const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function position(): Promise<Point> {
  return new Promise((ok, no) => {
    if (!navigator.geolocation)
      return no(Object.assign(new Error('La position n’est pas disponible sur cet appareil.'), { code: 'position' }));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) =>
        no(
          Object.assign(
            new Error(
              e.code === 1
                ? 'La position est refusée. Autorisez-la dans les réglages du téléphone, ou saisissez l’adresse.'
                : 'La position n’a pas pu être trouvée. Saisissez l’adresse.',
            ),
            { code: 'position' },
          ),
        ),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  });
}

/** Suit la position pendant une course. L'écran reste allumé tant que le suivi est actif. */
export function track(onPoint: (p: Point & { heading: number | null }) => void, onError: (message: string) => void): () => void {
  if (!navigator.geolocation) {
    onError('La position n’est pas disponible sur cet appareil.');
    return () => undefined;
  }
  const id = navigator.geolocation.watchPosition(
    (p) => onPoint({ lat: p.coords.latitude, lon: p.coords.longitude, heading: p.coords.heading }),
    (e) =>
      onError(
        e.code === 1
          ? 'La position est refusée : votre client ne voit pas votre approche.'
          : 'La position est momentanément introuvable.',
      ),
    { enableHighAccuracy: true, maximumAge: 5_000 },
  );
  let lock: any = null;
  const keep = async () => {
    try {
      lock = await (navigator as any).wakeLock?.request('screen');
    } catch {
      lock = null;
    }
  };
  keep();
  const again = () => document.visibilityState === 'visible' && keep();
  document.addEventListener('visibilitychange', again);
  return () => {
    navigator.geolocation.clearWatch(id);
    document.removeEventListener('visibilitychange', again);
    lock?.release?.();
  };
}

/** Partage par la feuille du système, sinon copie. Renvoie vrai si le texte a été copié. */
export async function share(data: { title?: string; text: string; url?: string }): Promise<boolean> {
  if (navigator.share) {
    try {
      await navigator.share(data);
      return false;
    } catch (error) {
      if ((error as Error).name === 'AbortError') return false;
    }
  }
  await copy([data.text, data.url].filter(Boolean).join('\n'));
  return true;
}
export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
}

export const smsLink = (phone: string | null, text: string) =>
  `sms:${phone ?? ''}${isApple() ? '&' : '?'}body=${encodeURIComponent(text)}`;
export const whatsappLink = (phone: string | null, text: string) =>
  `https://wa.me/${(phone ?? '').replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

/** Navigation dans l'application choisie par le chauffeur. */
export const guides = (p: Point & { label: string }) => {
  const at = `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
  return [
    ['Plans', `https://maps.apple.com/?daddr=${at}&dirflg=d`],
    ['Waze', `https://waze.com/ul?ll=${at}&navigate=yes`],
    ['Google Maps', `https://www.google.com/maps/dir/?api=1&destination=${at}&travelmode=driving`],
  ] as const;
};

/**
 * Remet un fichier à la personne. Sur iPhone la feuille de partage l'enregistre, l'imprime ou l'envoie : le téléchargement
 * classique n'aboutit pas dans l'application installée.
 */
export async function saveFile(name: string, type: string, content: string | Blob) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  if (isApple() && navigator.canShare) {
    const files = [new File([blob], name, { type })];
    if (navigator.canShare({ files })) {
      try {
        return await navigator.share({ files });
      } catch (error) {
        if ((error as Error).name === 'AbortError') return;
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const noticesAllowed = () => 'Notification' in window && Notification.permission === 'granted';
export async function askNotices(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  return (await Notification.requestPermission()) === 'granted';
}
export async function showSystemNotice(title: string, body: string, hash: string) {
  if (!noticesAllowed()) return;
  try {
    const worker = await navigator.serviceWorker?.ready;
    await worker?.showNotification(title, { body, icon: 'icons/icon-192.png', data: { hash } });
  } catch {
    // Une notification manquée reste lisible dans la liste des notifications.
  }
}

export const buzz = () => navigator.vibrate?.(12);

/** Réduit une photo avant de la garder : 1 600 pixels au plus, en JPEG. */
export async function shrink(file: File): Promise<string> {
  const asUrl = (b: Blob) =>
    new Promise<string>((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok(r.result as string);
      r.onerror = () => no(r.error);
      r.readAsDataURL(b);
    });
  if (file.type === 'application/pdf') {
    if (file.size > 1_500_000)
      throw Object.assign(new Error('Ce PDF dépasse 1,5 Mo. Envoyez plutôt une photo de la pièce.'), {
        code: 'payload_too_large',
      });
    return asUrl(file);
  }
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw Object.assign(new Error('Ce fichier n’est ni une image ni un PDF.'), { code: 'invalid' });
  const k = Math.min(1, 1_600 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * k);
  canvas.height = Math.round(image.height * k);
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.78);
}
