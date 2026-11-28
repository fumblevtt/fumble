import { Excalidraw } from '@excalidraw/excalidraw';
import type { DurableIncrement } from '@excalidraw/excalidraw/element/store';
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type {
  ExcalidrawImperativeAPI,
  ExcalidrawMountPayload,
  ExcalidrawProps,
} from '@excalidraw/excalidraw/types';
import { useEffect, useRef, useState } from 'react';
import { type ElementChange, elementChangesOf } from './elementChanges';
import { createFileTracker, type FileChange } from './fileChanges';
import type { Attachment, ComposedPlugins } from './plugin';

export type BoardEditor = { api: ExcalidrawImperativeAPI; focus: () => void };

function Attached({ api, attach }: { api: ExcalidrawImperativeAPI; attach: Attachment['attach'] }) {
  useEffect(() => attach(api) ?? undefined, [api, attach]);
  return null;
}

export interface ExcalidrawPlusProps {
  plugins: ComposedPlugins;
  initialData: ExcalidrawProps['initialData'];
  children?: ExcalidrawProps['children'];
  onReady?: (editor: BoardEditor) => void;
  onElementsChange?: (changes: readonly ElementChange[]) => void;
  /** Elements changed by what is still going on, as a drag, committed only once it ends. */
  onElementsLive?: (elements: readonly OrderedExcalidrawElement[]) => void;
  onFilesChange?: (changes: readonly FileChange[]) => void;
}

export function ExcalidrawPlus({
  plugins,
  initialData,
  children,
  onReady,
  onElementsChange,
  onElementsLive,
  onFilesChange,
}: ExcalidrawPlusProps) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const container = useRef<HTMLDivElement | null>(null);
  const [files] = useState(createFileTracker);

  const acceptsIncrement = (increment: DurableIncrement) =>
    elementChangesOf(increment).every(plugins.accepts);

  // Passed on every render: Excalidraw subscribes only if set on the first one.
  const onIncrement: ExcalidrawProps['onIncrement'] = (increment) => {
    if (increment.type === 'ephemeral') {
      const elements = Object.values(increment.change.elements);
      if (elements.length > 0) onElementsLive?.(elements);
      return;
    }
    if (!onElementsChange) return;
    const changes = elementChangesOf(increment as DurableIncrement);
    if (changes.length > 0) onElementsChange(changes);
  };

  const onChange: ExcalidrawProps['onChange'] = (elements, _appState, sceneFiles) => {
    if (!onFilesChange) return;
    const used = new Set(
      elements.flatMap((element) => ('fileId' in element && element.fileId) || []),
    );
    const changes = files.changes(sceneFiles, used);
    if (changes.length > 0) onFilesChange(changes);
  };

  return (
    <div
      {...plugins.container}
      className={`relative h-full w-full ${plugins.container.className}`}
    >
      <Excalidraw
        {...plugins.props}
        initialData={initialData}
        onMount={(payload: ExcalidrawMountPayload) => {
          container.current = payload.container;
        }}
        onInitialize={(instance: ExcalidrawImperativeAPI) => {
          files.reset(instance.getFiles());
          setApi(instance);
          onReady?.({ api: instance, focus: () => container.current?.focus() });
        }}
        onUnmount={() => setApi(null)}
        onBeforeIncrement={acceptsIncrement}
        onIncrement={onIncrement}
        onChange={onChange}
      >
        {children}
      </Excalidraw>
      {api &&
        plugins.attachments.map(({ name, attach }) => (
          <Attached
            key={name}
            api={api}
            attach={attach}
          />
        ))}
    </div>
  );
}
