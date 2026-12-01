import { languages } from '@codemirror/language-data';
import { LanguageDescription } from '@codemirror/language';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { makeStyles } from '@fluentui/react-components';
import { useEffect, useEffectEvent, useRef } from 'react';
import {
  createEditorExtensions,
  createTextEditorExtensions,
  type EditorCallbacks,
  textLanguage,
} from '../utils/editorExtensions';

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
  /** Opens a plain text file, highlighted by its name, instead of a note. */
  textFileName?: string;
}

export function MarkdownEditor({
  initialValue,
  extensions = [],
  textFileName,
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
  const textFileNameRef = useRef(textFileName);
  useEffect(() => {
    if (!containerRef.current) return;
    const fileName = textFileNameRef.current;
    const editorCallbacks = {
      onChange: (content: string, remote: boolean) => onChange(content, remote),
      getNoteNames: () => getNoteNames(),
      onOpenLink: (target: string) => onOpenLink(target),
    };
    const view = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: initialValueRef.current,
        extensions: [
          fileName === undefined
            ? createEditorExtensions(editorCallbacks)
            : createTextEditorExtensions(editorCallbacks),
          extensionsRef.current,
        ],
      }),
    });
    const description =
      fileName === undefined ? null : LanguageDescription.matchFilename(languages, fileName);
    let open = true;
    void description?.load().then((support) => {
      if (open) view.dispatch({ effects: textLanguage.reconfigure(support) });
    });
    return () => {
      open = false;
      view.destroy();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={classes.root}
    />
  );
}
