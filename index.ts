import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
(globalThis as { __leadTreeAppStartMs?: number }).__leadTreeAppStartMs ??= Date.now();
console.log('[startup] JS runtime reached index.ts');
registerRootComponent(App);
