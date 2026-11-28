import { showToast } from '@client/components/Toast/toast.service';
import { type OpenOptions, tabKey, useTabs, useTabsStore } from '@client/stores/tabs';
import { useTranslation } from 'react-i18next';
import type { CharacterEntry } from '../api/characters';

export function useOpenCharacter() {
  const { t } = useTranslation();
  const tabs = useTabsStore();
  return (entry: CharacterEntry, options?: OpenOptions) => {
    if (!entry.id || entry.isFolder) return;
    if (entry.disabled) {
      showToast({
        intent: 'warning',
        title: t('characters.disabled.title'),
        text: t('characters.disabled.text', { module: entry.moduleId ?? '?' }),
      });
      return;
    }
    tabs.getState().open('character', entry.id, options);
  };
}

export const useIsShownCharacter = (id: string | null) =>
  useTabs((state) => !!id && state.activeKey === tabKey({ kind: 'character', id }));
