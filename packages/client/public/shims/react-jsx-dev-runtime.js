const jsxDevRuntime = globalThis.__fumblevtt?.JSXDevRuntime;

if (!jsxDevRuntime) {
  throw new Error('The fumblevtt host development JSX runtime is not initialized.');
}

export const Fragment = jsxDevRuntime.Fragment;
export const jsxDEV = jsxDevRuntime.jsxDEV;
