import { Excalidraw } from '@excalidraw/excalidraw';
import {
  type ExcalidrawElement,
  type ExcalidrawImageElement,
  type NonDeletedExcalidrawElement,
  type Ordered,
  type OrderedExcalidrawElement,
} from '@excalidraw/excalidraw/element/types';
import {
  type BinaryFileData,
  type BinaryFiles,
  type ExcalidrawImperativeAPI,
  type ExcalidrawProps,
} from '@excalidraw/excalidraw/types';
import { useCallback, useRef } from 'react';
import { getShallowDiff, isDeepEqual } from '@fumblevtt/shared';
import { useThemeStore } from '@client/stores/theme';

export interface ExcalidrawPlusProps extends ExcalidrawProps {
  onElementCreated?: (id: string, value: OrderedExcalidrawElement) => void;
  onElementUpdated?: (id: string, value: Partial<OrderedExcalidrawElement>) => void;
  onElementDeleted?: (id: string) => void;

  onFileCreated?: (id: string, value: BinaryFileData) => void;
  onFileUpdated?: (id: string, value: BinaryFileData) => void;
  onFileDeleted?: (id: string) => void;

  /** Unlike excalidrawAPI, called once initialData is loaded, so it no longer overwrites changes. */
  onReady?: (api: ExcalidrawImperativeAPI, focusContainer: () => void) => void;
}

export const ExcalidrawPlus = (props: ExcalidrawPlusProps) => {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const {
    onChange: onExcalidrawChange,
    onElementCreated,
    onElementUpdated,
    onElementDeleted,
    onFileCreated,
    onFileUpdated,
    onFileDeleted,
    onReady,
  } = props;

  const previousElements = useRef<Record<string, ExcalidrawElement>>({});
  const handleElements = useCallback(
    (elements: readonly OrderedExcalidrawElement[]) => {
      for (const el of elements) {
        const prevEl = previousElements.current[el.id];

        const isRemote = el.customData?.eventSource === 'remote';
        if (isRemote) delete el.customData.eventSource;

        if (prevEl == null) {
          if (el.isDeleted) continue;
          previousElements.current[el.id] = structuredClone(el);
          if (!isRemote) onElementCreated?.(el.id, el);
          continue;
        }

        if (prevEl.versionNonce === el.versionNonce) continue;

        if (!prevEl.isDeleted && el.isDeleted) {
          if (!isRemote) onElementDeleted?.(el.id);
          delete previousElements.current[el.id];
          continue;
        }

        const diff: Partial<Record<string, unknown>> = getShallowDiff(prevEl, el);
        const previous: Partial<Record<string, unknown>> = prevEl;
        for (const key of Object.keys(diff)) {
          if (isDeepEqual(previous[key], diff[key])) delete diff[key];
        }
        if (Object.keys(diff).length === 0) continue;
        if (!isRemote) onElementUpdated?.(el.id, diff as Partial<OrderedExcalidrawElement>);
        previousElements.current[el.id] = structuredClone(el);
      }
    },
    [onElementCreated, onElementUpdated, onElementDeleted],
  );

  const previousFiles = useRef<BinaryFiles>({});
  const handleFiles = useCallback(
    (next: BinaryFiles) => {
      const elements = (apiRef.current?.getSceneElements() ?? []) as readonly Ordered<
        NonDeletedExcalidrawElement & ExcalidrawImageElement
      >[];
      const usedFileIds = new Set<string | null>(elements.map((e) => e.fileId));

      for (const [id, file] of Object.entries(next)) {
        const prevFile = previousFiles.current[id];
        const isUsed = usedFileIds.has(id);

        if (!isUsed) {
          if (!prevFile) continue;
          onFileDeleted?.(id);
          delete previousFiles.current[id];
          continue;
        }

        if (!prevFile) {
          onFileCreated?.(id, file);
          previousFiles.current[id] = structuredClone(file);
          continue;
        }

        if (prevFile.lastRetrieved === file.lastRetrieved) continue;
        onFileUpdated?.(id, file);
        previousFiles.current[id] = structuredClone(file);
      }
    },
    [onFileDeleted, onFileCreated, onFileUpdated],
  );

  const hasElementListeners = !!(onElementCreated || onElementUpdated || onElementDeleted);
  const hasFileListeners = !!(onFileCreated || onFileUpdated || onFileDeleted);

  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const focusContainer = useCallback(() => {
    containerRef.current?.querySelector<HTMLElement>('.excalidraw-container')?.focus();
  }, []);
  // Excalidraw calls onChange only once it is done loading.
  const isReady = useRef(false);
  const onChange = useCallback<NonNullable<ExcalidrawProps['onChange']>>(
    (elements, appState, files) => {
      onExcalidrawChange?.(elements, appState, files);
      setTheme(appState.theme);

      if (!isReady.current) {
        isReady.current = true;
        // The initial files come from the server: not new files to upload.
        previousFiles.current = { ...files };
        if (apiRef.current) onReady?.(apiRef.current, focusContainer);
      }

      if (hasElementListeners) handleElements(elements);
      if (hasFileListeners) handleFiles(files);
    },
    [
      onExcalidrawChange,
      hasElementListeners,
      hasFileListeners,
      handleElements,
      handleFiles,
      setTheme,
      onReady,
      focusContainer,
    ],
  );

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full"
    >
      <Excalidraw
        // Controlled, so every mounted scene shares the theme.
        theme={theme}
        {...props}
        excalidrawAPI={(api) => {
          apiRef.current = api;
          props.excalidrawAPI?.(api);
          previousFiles.current = api.getFiles();
          previousElements.current = Object.fromEntries(
            api.getSceneElements().map((el) => [el.id, structuredClone(el)]),
          );
        }}
        onChange={onChange}
      >
        {props.children}
      </Excalidraw>
    </div>
  );
};
