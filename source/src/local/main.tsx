import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LocalApp } from './LocalApp';
import { consumeAuthReturn } from './authLink';
import { initSession } from './session';
import { startCloudSync } from './cloud';

initSession();
startCloudSync();
consumeAuthReturn(); // lien de connexion reçu par e-mail ? (efface le jeton de l'adresse avant tout affichage)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocalApp />
  </StrictMode>,
);
