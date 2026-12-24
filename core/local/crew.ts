import type { Category } from '../safe/incidents.ts';
import type { Town } from './town.ts';

/**
 * Équipe fictive de la simulation. Elle traite les dossiers et les contestations avec les mêmes opérations que le pilotage,
 * pour montrer le suivi jusqu'à la clôture. Dans le service réel, ce sont des personnes, et aucune n'existe tant qu'il n'est pas ouvert.
 */
const TEAM = 's-equipe';
const FIRST: Partial<Record<Category, string>> = {
  assault: 'Votre dossier est ouvert en priorité. Vous ne serez plus mis en relation avec cette personne.',
  lost: 'Votre chauffeur vient de recevoir la description.',
};
const LAST: Partial<Record<Category, string>> = {
  driving: 'Les événements de cette course ont été relus et le chauffeur entendu. Un entretien de conduite lui est proposé.',
  behaviour: 'Le chauffeur a été entendu. Vous ne serez plus mis en relation.',
  assault: 'Le compte de cette personne est suspendu le temps de l’étude. Le dossier reste à la disposition de la justice.',
  aggressive: 'Ce client ne vous sera plus proposé. Votre score et votre place ne changent pas.',
  lost: 'Votre chauffeur a retrouvé l’objet. Convenez ensemble du retour.',
  price: 'Le prix payé est bien celui qui avait été annoncé.',
};

export async function crewTurn(town: Town): Promise<void> {
  const run = town.platform.run.bind(town.platform);
  const by = { accountId: TEAM };
  await town.work(async (ctx) => {
    if (await ctx.tx.get('account', TEAM)) return;
    await ctx.tx.insert('account', {
      id: TEAM,
      email: null,
      phone: null,
      firstName: 'Équipe',
      lastName: 'fictive',
      passwordHash: null,
      roles: ['operator'],
      status: 'active',
      fictional: true,
      createdAt: ctx.now,
    });
  });
  const now = town.now();
  const quiet = (at: string) => now - Date.parse(at) > 45_000;
  for (const i of await run('ops.incidents', {}, by)) {
    if (!quiet(i.updatedAt)) continue;
    const kind = i.category as Category;
    if (i.status === 'received')
      await run(
        'ops.incident',
        { id: i.id, status: 'review', text: FIRST[kind] ?? 'Une personne lit votre dossier et la course jointe.' },
        by,
      );
    else if (i.status === 'review')
      await run(
        'ops.incident',
        { id: i.id, status: 'closed', text: LAST[kind] ?? 'Votre dossier est traité. Écrivez ici pour le rouvrir.' },
        by,
      );
  }
  for (const c of await run('ops.contests', {}, by)) {
    // La contestation attend sa réponse le temps d'une relecture.
    const asked = town.firstSeen(`contest:${c.id}`);
    if (now - asked < 60_000) continue;
    const keep = c.reason?.startsWith('other') ?? false;
    const answer = keep ? 'Aucun élément ne permet de le retirer' : 'Relu avec le plan de la rue, l’événement est retiré';
    await run('ops.contest', { id: c.id, keep, answer }, by);
  }
}
