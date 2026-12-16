import './style.css';
import { Game } from './Game.js';

const root = document.getElementById('app');
const game = new Game(root);

// Exposed for quick debugging and QA automation from the browser console.
window.game = game;

game.init().catch((err) => {
  console.error('[CrimeCity] init failed', err);
  const text = document.getElementById('loading-text');
  if (text) text.textContent = `Could not start the game: ${err?.message || err}`;
});
