// MingoVerse client entry point.
import { initUI, show, afterLogin } from './ui.js';
import { getToken } from './net.js';
import { SaveManager } from './save.js';

(async function boot() {
  await initUI();
  if (getToken()) {
    try { await afterLogin(); return; } catch (e) { /* token expired -> auth screen */ }
  }
  show('auth');
})();
