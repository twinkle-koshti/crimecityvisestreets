import './style.css';
import { Game } from './core/Game.js';

// Entry point: create the game and attach it to #app.
const game = new Game(document.getElementById('app'));

// Exposed for quick debugging from the browser console.
window.game = game;

const hideLoading = () => {
  const el = document.getElementById('loading');
  if (!el) return;
  el.classList.add('done');
  setTimeout(() => el.remove(), 480);
};
requestAnimationFrame(() => requestAnimationFrame(hideLoading));
