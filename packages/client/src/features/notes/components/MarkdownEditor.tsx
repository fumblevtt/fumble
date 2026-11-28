import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { makeStyles } from '@fluentui/react-components';
import { useEffect, useEffectEvent, useRef } from 'react';
import { createEditorExtensions, type EditorCallbacks } from '../utils/editorExtensions';

const useStyles = makeStyles({
  root: {
    height: '100%',
    minHeight: 0,
  },
});

export interface MarkdownEditorProps extends EditorCallbacks {
  /** Later changes are ignored: key the editor to reset it. */
  initialValue: string;
  /** Read once, like the initial value. */
  extensions?: Extension;
}

export function MarkdownEditor({
  initialValue,
  extensions = [],
  ...callbacks
}: MarkdownEditorProps) {
  const classes = useStyles();
  const containerRef = useRef<HTMLDivElement>(null);
  const onChange = useEffectEvent((content: string, remote: boolean) =>
    callbacks.onChange(content, remote),
  );
  const getNoteNames = useEffectEvent(() => callbacks.getNoteNames());
  const onOpenLink = useEffectEvent((target: string) => callbacks.onOpenLink(target));

  const initialValueRef = useRef(initialValue);
  const extensionsRef = useRef(extensions);
  useEffect(() => {
    if (!containerRef.current) return;
    const view = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: initialValueRef.current,
        extensions: [
          createEditorExtensions({
            onChange: (content, remote) => onChange(content, remote),
            getNoteNames: () => getNoteNames(),
            onOpenLink: (target) => onOpenLink(target),
          }),
          extensionsRef.current,
        ],
      }),
    });
    return () => view.destroy();
  }, []);

  return (
    <div
      ref={containerRef}
      className={classes.root}
    />
  );
}
