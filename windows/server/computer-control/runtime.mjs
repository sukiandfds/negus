import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const installRoot = process.env.NEGUS_INSTALL_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const helperPath = path.join(installRoot, 'runtime/Negus Computer.app/Contents/MacOS/NegusComputer');
