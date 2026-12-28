// Lets the tools run the game's own modules in Node, with the vendored three.js.
import { registerHooks } from 'node:module';
registerHooks({ resolve: (s, c, next) => (s === 'three' ? { url: new URL('../vendor/three.module.js', import.meta.url).href, shortCircuit: true } : next(s, c)) });
