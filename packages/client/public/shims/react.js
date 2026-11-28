const react = globalThis.__fumblevtt?.React;

if (!react) {
  throw new Error('The fumblevtt host React instance is not initialized.');
}

export default react.default ?? react;
export const Children = react.Children;
export const Fragment = react.Fragment;
export const Profiler = react.Profiler;
export const StrictMode = react.StrictMode;
export const Suspense = react.Suspense;
export const act = react.act;
export const cloneElement = react.cloneElement;
export const createContext = react.createContext;
export const createElement = react.createElement;
export const createRef = react.createRef;
export const isValidElement = react.isValidElement;
export const lazy = react.lazy;
export const memo = react.memo;
export const startTransition = react.startTransition;
export const use = react.use;
export const useActionState = react.useActionState;
export const useCallback = react.useCallback;
export const useContext = react.useContext;
export const useDebugValue = react.useDebugValue;
export const useDeferredValue = react.useDeferredValue;
export const useEffect = react.useEffect;
export const useId = react.useId;
export const useImperativeHandle = react.useImperativeHandle;
export const useInsertionEffect = react.useInsertionEffect;
export const useLayoutEffect = react.useLayoutEffect;
export const useMemo = react.useMemo;
export const useOptimistic = react.useOptimistic;
export const useReducer = react.useReducer;
export const useRef = react.useRef;
export const useState = react.useState;
export const useSyncExternalStore = react.useSyncExternalStore;
export const useTransition = react.useTransition;
export const version = react.version;
