import type * as React from 'react';
import type * as JSXRuntime from 'react/jsx-runtime';
import type * as JSXDevRuntime from 'react/jsx-dev-runtime';

/** The app's React, which modules import through the import map in index.html (see public/shims). */
type ModuleRuntime = {
  React: typeof React;
  JSXRuntime: typeof JSXRuntime;
  JSXDevRuntime: typeof JSXDevRuntime;
};

declare global {
  var __fumblevtt: ModuleRuntime;
}

export {};
