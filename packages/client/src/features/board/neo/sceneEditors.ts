import type { DocumentSnapshot } from '@neo-excalidraw/core';
import { type BoardEditor, createBoardEditor } from './boardEditor';

const MAX_EDITORS = 5;

/** Recently shown scenes keep their editor, so history and viewport survive switching tabs. */
export class SceneEditors {
  private readonly editors = new Map<string, BoardEditor>();

  constructor(private readonly roomId: string) {}

  get(sceneId: string, document: DocumentSnapshot): BoardEditor {
    const existing = this.editors.get(sceneId);
    if (existing) {
      this.editors.delete(sceneId);
      this.editors.set(sceneId, existing);
      return existing;
    }
    const editor = createBoardEditor(this.roomId, document);
    this.editors.set(sceneId, editor);
    for (const [id, evicted] of this.editors) {
      if (this.editors.size <= MAX_EDITORS) break;
      this.editors.delete(id);
      evicted.dispose();
    }
    return editor;
  }

  peek(sceneId: string): BoardEditor | undefined {
    return this.editors.get(sceneId);
  }
}
