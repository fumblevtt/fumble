import { useEffect } from 'react';

const EDITABLE = 'input, textarea, select, [contenteditable="true"]';
const isEditable = (node: EventTarget | null) =>
  node instanceof Element && !!node.closest(EDITABLE);

// Canvas and drawer presses cancel the default action that would drop a text selection.
export function useReleaseSelection() {
  useEffect(() => {
    const release = (event: Event) => {
      if (!event.defaultPrevented) return;
      if (isEditable(event.target) || isEditable(document.activeElement)) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) selection.removeAllRanges();
    };
    window.addEventListener('pointerdown', release);
    window.addEventListener('mousedown', release);
    return () => {
      window.removeEventListener('pointerdown', release);
      window.removeEventListener('mousedown', release);
    };
  }, []);
}
