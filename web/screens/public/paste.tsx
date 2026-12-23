import { useState } from 'preact/hooks';
import { NAME } from '../../design/brand.tsx';
import { Button, Field, Sheet, toast } from '../../design/ui.tsx';
import { go } from '../../router.ts';

/** Reçoit un lien copié depuis un message. Sur iPhone, un lien touché s'ouvre dans Safari et non dans l'application installée. */
export function PasteLink({ label, hint }: { label: string; hint?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const use = (raw: string) => {
    const hash =
      /#\/([^\s]+)/.exec(raw)?.[1] ??
      (raw.trim().startsWith('~')
        ? `${raw.trim().startsWith('~c') ? 'c' : raw.trim().startsWith('~d') ? 'd' : 'r'}/${raw.trim()}`
        : null);
    if (!hash) return false;
    setOpen(false);
    setText('');
    go(hash);
    return true;
  };
  const paste = async () => {
    try {
      if (use(await navigator.clipboard.readText())) return;
    } catch {
      // Lecture refusée ou impossible : la saisie à la main prend le relais.
    }
    setOpen(true);
  };
  return (
    <>
      <Button kind="calme" icon="link" onClick={paste}>
        {label}
      </Button>
      {hint && <p class="petit doux">{hint}</p>}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Coller le lien"
        footer={
          <Button
            disabled={!text.trim()}
            onClick={() => !use(text) && toast(`Ce texte ne contient pas de lien ${NAME}.`, { bad: true })}
          >
            Ouvrir
          </Button>
        }
      >
        <Field
          label="Lien reçu"
          lines
          value={text}
          onInput={setText}
          hint="Dans le message, appuyez longtemps sur le lien, puis « Copier »."
        />
      </Sheet>
    </>
  );
}
