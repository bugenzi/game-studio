import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './http.js';
import { createStore } from './store.js';

const gamesDir = resolve(process.env.GAMES_DIR ?? fileURLToPath(new URL('../../games', import.meta.url)));
const webDir = fileURLToPath(new URL('../web', import.meta.url));
const port = Number(process.env.PORT ?? 4330);
const server = createServer({ store: createStore(gamesDir), gamesDir, webDir });
server.listen(port, process.env.BIND ?? '127.0.0.1', () => console.log(`board on http://localhost:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(); server.closeAllConnections(); });
