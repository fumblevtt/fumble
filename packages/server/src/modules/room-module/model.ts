import type { ModuleManifest } from '@fumblevtt/sdk';
import { t } from 'elysia';

const relativeFile = t.String({ minLength: 1, maxLength: 512, pattern: '^[^/\\\\][^\\\\]*$' });

export namespace RoomModuleModel {
  export const manifest = t.Object(
    {
      id: t.String({ minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9._-]+$' }),
      title: t.String({ minLength: 1, maxLength: 200 }),
      version: t.String({ minLength: 1, maxLength: 64 }),
      description: t.Optional(t.String({ maxLength: 2000 })),
      authors: t.Optional(t.Array(t.String({ maxLength: 200 }), { maxItems: 50 })),
      esmodule: relativeFile,
      styles: t.Optional(t.Array(relativeFile, { maxItems: 20 })),
      languages: t.Optional(
        t.Array(
          t.Object(
            {
              lang: t.String({ minLength: 1, maxLength: 16 }),
              name: t.Optional(t.String({ maxLength: 100 })),
              path: relativeFile,
            },
            { additionalProperties: true },
          ),
          { maxItems: 50 },
        ),
      ),
    },
    { additionalProperties: true },
  );

  export const source = t.Object({
    url: t.Optional(t.String({ minLength: 1, maxLength: 2048 })),
    folder: t.Optional(t.String({ minLength: 1, maxLength: 1024 })),
  });

  export const moduleId = t.String({ minLength: 1, maxLength: 128 });

  export const downloadId = t.String({ minLength: 1, maxLength: 64 });

  export const changes = t.Object({
    install: t.Array(downloadId, { maxItems: 20 }),
    remove: t.Array(moduleId, { maxItems: 50 }),
    enabled: t.Optional(t.Record(t.String(), t.Boolean())),
  });

  export const discard = t.Object({ downloads: t.Array(downloadId, { maxItems: 50 }) });

  export const download = t.Object({
    downloadId: t.String(),
    id: t.String(),
    title: t.String(),
    version: t.String(),
    description: t.Optional(t.String()),
  });

  export const knownModule = t.Object({
    id: t.String(),
    title: t.String(),
    description: t.Optional(t.String()),
    url: t.String(),
  });

  export const dto = t.Object({
    moduleId: t.String(),
    enabled: t.Boolean(),
    /** Changes with every install, so browsers never use an outdated file. */
    installId: t.String(),
    url: t.Nullable(t.String()),
    folder: t.Nullable(t.String()),
    uploaded: t.Nullable(t.String()),
    title: t.String(),
    version: t.String(),
    description: t.Optional(t.String()),
    esmodule: t.String(),
    styles: t.Array(t.String()),
    languages: t.Array(t.Object({ lang: t.String(), path: t.String() })),
  });

  export const uploadPaths = t.Array(t.String({ maxLength: 1024 }), { maxItems: 2000 });

  /** Paths come as a JSON string since forms carry no lists; Elysia parses it in forms, so both arrive. */
  export const upload = t.Object({
    files: t.Files({ maxItems: 2000 }),
    paths: t.Union([uploadPaths, t.String({ maxLength: 500_000 })]),
  });

  export const updateCheck = t.Object({ download: t.Nullable(download) });
}

export type RoomModuleDTO = typeof RoomModuleModel.dto.static;
export type RoomModuleSource = typeof RoomModuleModel.source.static;
export type RoomModuleChanges = typeof RoomModuleModel.changes.static;
export type ModuleDownload = typeof RoomModuleModel.download.static;
export type KnownModule = typeof RoomModuleModel.knownModule.static;

export type PreparedModule = {
  manifest: ModuleManifest;
  source: string;
  files: Map<string, Uint8Array> | null;
};
