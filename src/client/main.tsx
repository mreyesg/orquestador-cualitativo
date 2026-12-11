import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { HelpLevelProvider } from './helpLevel.tsx';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Falta el elemento #root');
createRoot(root).render(
  <StrictMode>
    <HelpLevelProvider>
      <App />
    </HelpLevelProvider>
  </StrictMode>,
);
