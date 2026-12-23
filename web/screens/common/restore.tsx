import { NAME } from '../../design/brand.tsx';
import { Icon } from '../../design/icons.tsx';
import { confirm, toast } from '../../design/ui.tsx';
import { leave, localPlatform } from '../../platform/session.ts';

/** Remet dans ce téléphone une sauvegarde faite sur un autre. */
export function Restore({ first }: { first?: boolean }) {
  const restore = async (file: File) => {
    // Sur un téléphone neuf il n'y a rien à perdre : la question ne se pose pas.
    if (
      !first &&
      !(await confirm({
        title: 'Remplacer les données ?',
        text: 'Tout ce qui est dans ce téléphone sera remplacé par le contenu du fichier.',
        yes: 'Remplacer',
      }))
    )
      return;
    try {
      await localPlatform().restore(await file.text());
    } catch {
      return toast(`Ce fichier n’est pas une sauvegarde de ${NAME}.`, { bad: true });
    }
    leave();
    location.hash = '#/';
    location.reload();
  };
  const input = (
    <input
      id="sauvegarde"
      type="file"
      accept="application/json,.json"
      class="sr"
      onChange={(e) => {
        const target = e.target as HTMLInputElement;
        const [file] = target.files ?? [];
        if (file) restore(file);
        target.value = '';
      }}
    />
  );
  if (first)
    return (
      <label
        for="sauvegarde"
        class="lien petit"
        style={{ alignSelf: 'center', cursor: 'pointer', minHeight: 44, display: 'grid', placeItems: 'center' }}
      >
        Reprendre une sauvegarde
        {input}
      </label>
    );
  return (
    <label for="sauvegarde" class="ligne" style={{ cursor: 'pointer' }}>
      <Icon name="upload" />
      <span class="plein">
        <span class="fort" style={{ display: 'block', fontSize: '1.03rem' }}>
          Reprendre une sauvegarde
        </span>
      </span>
      {input}
    </label>
  );
}
