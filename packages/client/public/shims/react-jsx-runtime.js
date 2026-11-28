const jsxRuntime = globalThis.__fumblevtt?.JSXRuntime;

if (!jsxRuntime) {
  throw new Error('The fumblevtt host JSX runtime is not initialized.');
}

export const Fragment = jsxRuntime.Fragment;
export const jsx = jsxRuntime.jsx;
export const jsxs = jsxRuntime.jsxs;
