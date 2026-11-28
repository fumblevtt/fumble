import type { ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types';
import type { ElementActions, LayeredElement } from '@fumblevtt/shared';
import type { HTMLAttributes } from 'react';
import type { ElementChange } from './elementChanges';

const SHARED_PROPS: ReadonlySet<string> = new Set(['UIOptions', 'onPaste', 'onDuplicate']);

export type PluginProps = Omit<
  ExcalidrawProps,
  | 'onIncrement'
  | 'onBeforeIncrement'
  | 'onChange'
  | 'onMount'
  | 'onUnmount'
  | 'onInitialize'
  | 'onExcalidrawAPI'
  | 'initialData'
  | 'children'
>;

type ContainerProps = Pick<
  HTMLAttributes<HTMLDivElement>,
  'className' | 'onAuxClickCapture' | 'onPasteCapture' | 'onDropCapture' | 'onDoubleClickCapture'
>;

export interface BoardPlugin {
  readonly name: string;
  readonly toBoard?: (element: LayeredElement) => LayeredElement;
  readonly accepts?: (change: ElementChange) => boolean;
  readonly prepare?: (action: ElementActions) => ElementActions;
  readonly props?: PluginProps;
  readonly container?: ContainerProps;
  readonly attach?: (api: ExcalidrawImperativeAPI) => (() => void) | void;
}

export type Attachment = {
  readonly name: string;
  readonly attach: NonNullable<BoardPlugin['attach']>;
};

export type ComposedPlugins = Required<
  Pick<BoardPlugin, 'toBoard' | 'accepts' | 'prepare' | 'props'>
> & {
  readonly container: Required<ContainerProps>;
  // Attached one by one, so a plugin re-attaches only when its own `attach` changes.
  readonly attachments: readonly Attachment[];
};

type UIOptions = NonNullable<PluginProps['UIOptions']>;
type OnPaste = NonNullable<PluginProps['onPaste']>;
type OnDuplicate = NonNullable<PluginProps['onDuplicate']>;

const mergeUIOptions = (options: readonly UIOptions[]): UIOptions =>
  options.reduce((merged, next) => ({
    ...merged,
    ...next,
    canvasActions: { ...merged.canvasActions, ...next.canvasActions },
    ...((merged.tools || next.tools) && { tools: { image: true, ...merged.tools, ...next.tools } }),
  }));

const chainPaste =
  (handlers: readonly OnPaste[]): OnPaste =>
  async (data, event) => {
    for (const handler of handlers) {
      if ((await handler(data, event)) === false) return false;
    }
    return true;
  };

const chainDuplicate =
  (handlers: readonly OnDuplicate[]): OnDuplicate =>
  (nextElements, prevElements, data) => {
    let duplicates = nextElements;
    for (const handler of handlers) {
      const result = handler(duplicates, prevElements, data);
      if (result === false) return false;
      if (result) duplicates = result;
    }
    return duplicates === nextElements ? undefined : [...duplicates];
  };

function composeProps(plugins: readonly BoardPlugin[]): PluginProps {
  const owners = new Map<string, string>();
  const owned: Record<string, unknown> = {};
  for (const plugin of plugins) {
    for (const [key, value] of Object.entries(plugin.props ?? {})) {
      if (value === undefined || SHARED_PROPS.has(key)) continue;
      const owner = owners.get(key);
      if (owner) throw new Error(`Board plugins ${owner} and ${plugin.name} both set ${key}`);
      owners.set(key, plugin.name);
      owned[key] = value;
    }
  }
  const options = plugins.flatMap((plugin) => plugin.props?.UIOptions ?? []);
  const paste = plugins.flatMap((plugin) => plugin.props?.onPaste ?? []);
  const duplicate = plugins.flatMap((plugin) => plugin.props?.onDuplicate ?? []);
  return {
    ...owned,
    ...(options.length > 0 && { UIOptions: mergeUIOptions(options) }),
    ...(paste.length > 0 && { onPaste: chainPaste(paste) }),
    ...(duplicate.length > 0 && { onDuplicate: chainDuplicate(duplicate) }),
  };
}

const chain =
  <E>(handlers: readonly ((event: E) => void)[]) =>
  (event: E) => {
    for (const handler of handlers) handler(event);
  };

export function composePlugins(plugins: readonly BoardPlugin[]): ComposedPlugins {
  const toBoard = plugins.flatMap((plugin) => plugin.toBoard ?? []);
  const accepts = plugins.flatMap((plugin) => plugin.accepts ?? []);
  const prepare = plugins.flatMap((plugin) => plugin.prepare ?? []);

  return {
    toBoard: (element) => toBoard.reduce((next, step) => step(next), element),
    accepts: (change) => accepts.every((check) => check(change)),
    prepare: (action) => prepare.reduce((next, step) => step(next), action),
    props: composeProps(plugins),
    container: {
      className: plugins.flatMap((plugin) => plugin.container?.className ?? []).join(' '),
      onAuxClickCapture: chain(
        plugins.flatMap((plugin) => plugin.container?.onAuxClickCapture ?? []),
      ),
      onPasteCapture: chain(plugins.flatMap((plugin) => plugin.container?.onPasteCapture ?? [])),
      onDropCapture: chain(plugins.flatMap((plugin) => plugin.container?.onDropCapture ?? [])),
      onDoubleClickCapture: chain(
        plugins.flatMap((plugin) => plugin.container?.onDoubleClickCapture ?? []),
      ),
    },
    attachments: plugins.flatMap(({ name, attach }) => (attach ? [{ name, attach }] : [])),
  };
}
