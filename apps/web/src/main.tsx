import { WS_PATH } from '@tradingnerd/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { chartRoute } from './chart/route';
import { GatewayConnection, gatewaySocketUrl } from './data/GatewayConnection';
import { drawingStore } from './drawings/drawingStore';
import { templateStore } from './drawings/templateStore';
import { LAST_INTERVAL_KEY, LAST_SYMBOL_KEY } from './layout/AppShell';
import { documentSaves } from './lib/documentSaves';
import { installLastSave, onLastSave } from './lib/lastSave';
import { readJson } from './lib/storage';
import { installSwipeGuard, isSafari } from './lib/swipeGuard';
import { applyTheme } from './theme/cssVariables';
import { darkTheme } from './theme/tokens';
import './styles/global.css';

applyTheme(document.documentElement, darkTheme);

// One connection for the whole page, created outside React so StrictMode's double effects in
// development never open and close extra sockets.
const gateway = new GatewayConnection(gatewaySocketUrl(window.location, WS_PATH));
gateway.start();

// What isn't saved yet goes as the page closes, the drawings first (docs/SPEC.md §4.51).
for (const saver of [drawingStore, templateStore, documentSaves]) onLastSave(saver);
installLastSave(window);

if (isSafari()) installSwipeGuard(window);

const root = document.getElementById('root');
if (!root) throw new Error('#root element is missing from index.html');

createRoot(root).render(
  <StrictMode>
    <App
      gateway={gateway}
      route={chartRoute(
        window.location.search,
        readJson(LAST_INTERVAL_KEY),
        readJson(LAST_SYMBOL_KEY),
      )}
    />
  </StrictMode>,
);
