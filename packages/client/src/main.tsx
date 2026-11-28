import { App } from '@client/app/app';
import { registerBuiltInPanels } from '@client/app/panels';
import * as React from 'react';
import * as JSXRuntime from 'react/jsx-runtime';
import * as JSXDevRuntime from 'react/jsx-dev-runtime';
import { syncThemeAttribute } from '@client/stores/theme';
import { createRoot } from 'react-dom/client';
import '@client/lib/i18n';
import './styles.css';

// Modules share the app's React instead of bundling their own.
globalThis.__fumblevtt = { React, JSXRuntime, JSXDevRuntime };
syncThemeAttribute();
registerBuiltInPanels();

// The build ships Excalidraw's fonts, so it works without internet access.
if (import.meta.env.PROD) window.EXCALIDRAW_ASSET_PATH = '/';

const rootElement = document.getElementById('root')!;
if (!rootElement.innerHTML) {
  const root = createRoot(rootElement);
  root.render(<App />);
}
