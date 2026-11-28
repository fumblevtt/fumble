import type { SidePanel } from '@client/lib/sidePanels';
import { RolePermission } from '@fumblevtt/shared';
import { ImageMultipleFilled, ImageMultipleRegular } from '@fluentui/react-icons';
import { ScenesDrawer } from './components/ScenesDrawer';

export const scenesPanel: SidePanel = {
  id: 'scenes',
  title: 'scenes.drawer.title',
  icon: { active: <ImageMultipleFilled />, inactive: <ImageMultipleRegular /> },
  side: 'left',
  isAvailable: ({ can }) => can(RolePermission.NavigateScenes),
  render: ({ sceneId, activeSceneId }) => (
    <ScenesDrawer
      sceneId={sceneId}
      activeSceneId={activeSceneId}
    />
  ),
};
