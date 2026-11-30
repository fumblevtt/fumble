import type { DocumentSnapshot } from '@drawback/core';
import { type BoardEditor, createBoardEditor } from './boardEditor';
import { persistViewport, restoreViewport } from './viewportStorage';

const MAX_EDITORS = 5;

/** Recently shown scenes keep their editor, so history and viewport survive switching tabs. */
export class SceneEditors {
  private readonly editors = new Map<string, BoardEditor>();
  private readonly stopPersisting = new Map<string, () => void>();
  private readonly restored = new Set<string>();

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
    this.stopPersisting.set(sceneId, persistViewport(editor, this.roomId, sceneId));
    for (const [id, evicted] of this.editors) {
      if (this.editors.size <= MAX_EDITORS) break;
      this.editors.delete(id);
      this.stopPersisting.get(id)?.();
      this.stopPersisting.delete(id);
      this.restored.delete(id);
      evicted.dispose();
    }
    return editor;
  }

  /** Restores the scene's saved viewport the first time its canvas mounts. */
  restoreViewport(sceneId: string): void {
    const editor = this.editors.get(sceneId);
    if (!editor || this.restored.has(sceneId)) return;
    this.restored.add(sceneId);
    restoreViewport(editor, this.roomId, sceneId);
  }

  peek(sceneId: string): BoardEditor | undefined {
    return this.editors.get(sceneId);
  }
}
