// Stands in for React in unit tests, which cover logic that renders nothing.
const hook = () => {
  throw new Error("React hooks are not available in unit tests");
};

export const createContext = (initial: unknown) => ({ initial });
export const createElement = () => null;
export const Fragment = "f";
export const useState = hook;
export const useEffect = hook;
export const useLayoutEffect = hook;
export const useRef = hook;
export const useCallback = hook;
export const useMemo = hook;
export class Component {}
export const lazy = hook;
