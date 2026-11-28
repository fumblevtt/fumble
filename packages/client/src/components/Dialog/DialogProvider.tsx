import {
  createContext,
  Fragment,
  type ComponentType,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

let nextDialogId = 0;

export interface DialogContentProps<Result> {
  onClose: (result: Result) => void;
}

type OpenDialog = <Props, Result>(
  Content: ComponentType<Props & DialogContentProps<Result>>,
  props: Props,
) => { result: Promise<Result | null>; dismiss: () => void };

const DialogContext = createContext<{ openDialog: OpenDialog } | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [dialogs, setDialogs] = useState<{ id: number; content: ReactNode }[]>([]);

  const openDialog = useCallback<OpenDialog>(
    <Props, Result>(Content: ComponentType<Props & DialogContentProps<Result>>, props: Props) => {
      const id = nextDialogId++;
      const { promise, resolve } = Promise.withResolvers<Result | null>();
      const close = (result: Result | null) => {
        resolve(result);
        setDialogs((current) => current.filter((dialog) => dialog.id !== id));
      };
      setDialogs((current) => [
        ...current,
        {
          id,
          content: (
            <Content
              {...props}
              onClose={close}
            />
          ),
        },
      ]);
      return { result: promise, dismiss: () => close(null) };
    },
    [],
  );

  const contextValue = useMemo(() => ({ openDialog }), [openDialog]);

  return (
    <DialogContext.Provider value={contextValue}>
      {children}
      {dialogs.map(({ id, content }) => (
        <Fragment key={id}>{content}</Fragment>
      ))}
    </DialogContext.Provider>
  );
}

export function useDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error('useDialog must be inside DialogProvider');
  const owned = useRef(new Set<() => void>());

  useEffect(() => {
    const dismissAll = owned.current;
    return () => {
      for (const dismiss of dismissAll) dismiss();
    };
  }, []);

  const openDialog = useCallback(
    <Props, Result>(Content: ComponentType<Props & DialogContentProps<Result>>, props: Props) => {
      const { result, dismiss } = ctx.openDialog(Content, props);
      owned.current.add(dismiss);
      void result.then(() => owned.current.delete(dismiss));
      return result;
    },
    [ctx],
  );

  return { openDialog };
}
