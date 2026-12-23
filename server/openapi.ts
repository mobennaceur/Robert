import { ERRORS } from '../core/api/errors.ts';
import { OPS } from '../core/api/index.ts';
import type { Op } from '../core/api/op.ts';

const ROLES = {
  public: 'Ouvert à tous.',
  user: 'Compte connecté.',
  client: 'Compte client.',
  driver: 'Compte chauffeur.',
  operator: 'Équipe ROBERT.',
  system: '',
};

/** Description OpenAPI 3.1 tirée du contrat. Elle ne peut pas s'écarter du code : les schémas sont ceux qui vérifient les requêtes. */
export function openapi(version: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [name, op] of Object.entries(OPS) as [string, Op][]) {
    if (op.role === 'system') continue;
    const shape = op.input.json as { properties: Record<string, object>; required: string[] };
    const inPath = [...op.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    const rest = Object.keys(shape.properties).filter((k) => !inPath.includes(k));
    const query = op.method === 'GET' || op.method === 'DELETE';
    paths[op.path] ??= {};
    paths[op.path][op.method.toLowerCase()] = {
      operationId: name,
      tags: [op.tag],
      summary: op.summary,
      description: `Accès : ${ROLES[op.role]}`,
      ...(op.role === 'public' ? { security: [] } : {}),
      parameters: [
        ...inPath.map((k) => ({ name: k, in: 'path', required: true, schema: shape.properties[k] })),
        ...(query
          ? rest.map((k) => ({ name: k, in: 'query', required: shape.required.includes(k), schema: shape.properties[k] }))
          : []),
      ],
      ...(!query && rest.length
        ? {
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: Object.fromEntries(rest.map((k) => [k, shape.properties[k]])),
                    required: shape.required.filter((k) => rest.includes(k)),
                    additionalProperties: false,
                  },
                },
              },
            },
          }
        : {}),
      responses: { 200: { description: 'Succès' }, default: { $ref: '#/components/responses/Erreur' } },
    };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'API ROBERT',
      version,
      description: 'Montants en centimes d’euro TTC. Dates en ISO 8601, UTC. Fichier produit à partir du contrat core/api.',
    },
    servers: [{ url: '/' }],
    security: [{ jeton: [] }],
    tags: [...new Set((Object.values(OPS) as Op[]).filter((o) => o.role !== 'system').map((o) => o.tag))].map((name) => ({
      name,
    })),
    paths,
    components: {
      securitySchemes: { jeton: { type: 'http', scheme: 'bearer' } },
      responses: {
        Erreur: {
          description: 'Erreur prévue. Le code est stable, le message est destiné à l’utilisateur.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  error: {
                    type: 'object',
                    properties: {
                      code: { type: 'string', enum: Object.keys(ERRORS) },
                      message: { type: 'string' },
                      field: { type: 'string' },
                      requestId: { type: 'string' },
                    },
                    required: ['code', 'message', 'requestId'],
                  },
                },
              },
            },
          },
        },
      },
    },
  };
}
