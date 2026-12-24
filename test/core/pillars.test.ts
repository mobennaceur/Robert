import { MemoryStore } from '../../core/store/memory.ts';
import { pillars } from './pillars.ts';

pillars(async () => new MemoryStore());
