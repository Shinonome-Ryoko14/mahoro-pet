import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import './styles.css';

// Add the shell class before the first paint so the transparent desktop window never flashes
// the opaque web-preview background.
if (window.mahoroDesktop) {
  document.documentElement.classList.add('electron');
  document.body.classList.add('electron');
}

const root = document.getElementById('root');
if (!root) throw new Error('#root is missing');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
