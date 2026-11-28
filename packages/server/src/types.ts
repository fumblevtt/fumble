import type { BinaryFileData } from '@excalidraw/excalidraw/types';

export type LayeredBinaryFileData = BinaryFileData & { layerId: string; ownerId: string };
