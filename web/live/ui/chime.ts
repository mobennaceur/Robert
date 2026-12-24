import { settings } from '../state/app.ts';

/**
 * Deux sons courts, fabriqués par le téléphone : aucune donnée à charger. Le chauffeur regarde la route, pas l'écran ;
 * une demande doit s'entendre. L'interrupteur « silencieux » de l'iPhone est respecté.
 */
let audio: AudioContext | null = null;

/** Un iPhone n'autorise le son qu'après un premier appui. */
addEventListener(
  'pointerdown',
  () => {
    audio ??= new AudioContext();
    void audio.resume();
  },
  { once: true },
);

/** Notes en hertz, jouées l'une après l'autre. La demande monte, la nouvelle se pose. */
const TUNES = { demande: [523.25, 659.25, 783.99], nouvelle: [659.25, 523.25] };

export function chime(tune: keyof typeof TUNES) {
  if (!settings.value.sound || audio?.state !== 'running') return;
  const { currentTime: now, destination } = audio;
  for (const [i, hertz] of TUNES[tune].entries()) {
    const at = now + i * 0.13;
    const voice = audio.createOscillator();
    const level = audio.createGain();
    voice.type = 'triangle';
    voice.frequency.value = hertz;
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(0.22, at + 0.012);
    level.gain.exponentialRampToValueAtTime(0.001, at + 0.42);
    voice.connect(level).connect(destination);
    voice.start(at);
    voice.stop(at + 0.45);
  }
}
