import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/tokens.css';
import './styles/global.css';
import './styles/folio.css';
import './styles/preferences.css';
import './styles/visual-recovery.css';
import './styles/transport.css';
import './styles/overlay.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
