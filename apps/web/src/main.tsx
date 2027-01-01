import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import './hub-ui.css';
import './scene-art.css';

const root = document.getElementById('root');

if (!root) {
  throw new Error('Не найден корневой DOM-элемент приложения');
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
