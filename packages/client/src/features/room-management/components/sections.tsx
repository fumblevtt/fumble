import { createContext, useContext, useEffect } from 'react';

export const SECTIONS = ['general', 'users', 'permissions', 'modules'] as const;
export type SectionId = (typeof SECTIONS)[number];

/** Saves the section's changes; false when they could not be saved (it says why itself). */
export type SaveSection = () => Promise<boolean>;

type SectionRegistry = {
  setDirty: (id: SectionId, dirty: boolean) => void;
  setSave: (id: SectionId, save: SaveSection | null) => void;
};

export const SectionRegistryContext = createContext<SectionRegistry | null>(null);

/**
 * Hands a section's unsaved state and its save to the dialog's one Save button. Discarding remounts
 * the section, so it needs nothing for that.
 */
export function useSectionSave(id: SectionId, dirty: boolean, save: SaveSection) {
  const registry = useContext(SectionRegistryContext);
  useEffect(() => {
    registry?.setDirty(id, dirty);
  }, [registry, id, dirty]);
  // Every render, so the dialog saves with the latest values.
  useEffect(() => {
    registry?.setSave(id, save);
  });
  useEffect(
    () => () => {
      registry?.setDirty(id, false);
      registry?.setSave(id, null);
    },
    [registry, id],
  );
}
