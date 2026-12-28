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
import './styles/interaction.css';
import './styles/header.css';
import './styles/settings-hub.css';
import './styles/i18n.css';
import './styles/language-picker.css';
import { installPressFeedback } from './lib/pressFeedback';

const removePressFeedback = installPressFeedback();
if (import.meta.hot) import.meta.hot.dispose(removePressFeedback);

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
