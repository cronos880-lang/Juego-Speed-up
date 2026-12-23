import { it } from 'vitest';
import { prepararFisica } from '../src/fisica/mundo';
import { jugar } from './jugar';

await prepararFisica();

it('incluso en sentido contrario, la partida acaba', () => { jugar(true, true); }, 90_000);
