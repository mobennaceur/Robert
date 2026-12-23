import pg from 'pg';
import { generateVAPIDKeys } from 'web-push';
import { migrate } from './migrate.ts';

/**
 * Commandes d'exploitation :
 *   node server/cli.ts cles                      crée les clés de notification
 *   node server/cli.ts migrer                    applique les migrations sans ouvrir le serveur
 *   node server/cli.ts equipe ajouter <e-mail>   donne l'accès au pilotage à un compte existant
 *   node server/cli.ts equipe retirer <e-mail>
 */
const [command, ...args] = process.argv.slice(2);
const HELP = 'Commandes : cles | migrer | equipe ajouter <e-mail> | equipe retirer <e-mail>';

const withBase = async (work: (pool: pg.Pool) => Promise<void>) => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL est obligatoire');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  try {
    await work(pool);
  } finally {
    await pool.end();
  }
};

async function main() {
  if (command === 'cles') {
    const k = generateVAPIDKeys();
    console.log(`ROBERT_PUSH_PUBLIC_KEY=${k.publicKey}\nROBERT_PUSH_PRIVATE_KEY=${k.privateKey}`);
  } else if (command === 'migrer') {
    await withBase(async (pool) => console.log((await migrate(pool)).join('\n') || 'Aucune migration à appliquer.'));
  } else if (command === 'equipe' && ['ajouter', 'retirer'].includes(args[0]) && args[1]) {
    const email = args[1].toLowerCase();
    await withBase(async (pool) => {
      const change =
        args[0] === 'ajouter'
          ? `CASE WHEN "roles" ? 'operator' THEN "roles" ELSE "roles" || '["operator"]' END`
          : `"roles" - 'operator'`;
      const r = await pool.query(
        `UPDATE "account" SET "roles" = ${change} WHERE "email" = $1 AND "status" = 'active' RETURNING "id", "roles"`,
        [email],
      );
      if (!r.rowCount)
        throw new Error('Aucun compte actif avec cette adresse. La personne doit d’abord s’inscrire dans l’application.');
      await pool.query(
        'INSERT INTO "audit" ("id", "actor_id", "action", "target", "data", "at") VALUES ($1, NULL, $2, $3, $4, now())',
        [crypto.randomUUID(), `cli.equipe.${args[0]}`, r.rows[0].id, '{}'],
      );
      console.log(`Rôles du compte : ${r.rows[0].roles.join(', ')}`);
    });
  } else {
    console.log(HELP);
    if (command) process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error((error as Error).message);
  process.exit(1);
});
