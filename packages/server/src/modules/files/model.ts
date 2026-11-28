import { t } from 'elysia';

export namespace FileModel {
  export const senderQuery = t.Object({
    socketId: t.Optional(t.String({ maxLength: 64 })),
  });

  // Every field Excalidraw needs must be listed: unlisted fields are stripped.
  export const fileInputModel = t.Object({
    id: t.String(),
    file: t.Object({
      id: t.Optional(t.String()),
      dataURL: t.String(),
      mimeType: t.String(),
      created: t.Optional(t.Number()),
      lastRetrieved: t.Optional(t.Number()),
      version: t.Optional(t.Number()),
      layerId: t.Optional(t.String()),
      ownerId: t.Optional(t.String()),
    }),
  });
}
