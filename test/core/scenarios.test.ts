import { describe } from 'node:test';
import { MemoryStore } from '../../core/store/memory.ts';
import { scenarios } from './scenarios.ts';

describe('parcours sur le magasin en mémoire', () => scenarios(async () => new MemoryStore()));
