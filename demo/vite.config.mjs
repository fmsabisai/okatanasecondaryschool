/* The real website with a small stand-in for Firebase:  npx vite --config demo/vite.config.mjs  (port 5300) */
import base from '../vite.config.js'; import { mergeConfig } from 'vite'; import { fileURLToPath } from 'node:url';
const at = (f) => fileURLToPath(new URL(`./fake/${f}.js`, import.meta.url));
export default mergeConfig(base, { server: { port: 5300, strictPort: true, fs: { strict: false } }, cacheDir: '/tmp/vite-demo', resolve: { alias: [['app', 'app'], ['auth', 'auth'], ['firestore', 'firestore'], ['database', 'database']].map(([m, f]) => ({ find: `firebase/${m}`, replacement: at(f) })) }, ssr: { noExternal: ['firebase'] } });
