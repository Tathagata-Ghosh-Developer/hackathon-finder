import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource/silkscreen/400.css';
import './design.css';
import { DesignSuite } from './DesignSuite.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DesignSuite />
  </StrictMode>,
);
