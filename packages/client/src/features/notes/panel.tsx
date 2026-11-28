import type { SidePanel } from '@client/lib/sidePanels';
import { RolePermission } from '@fumblevtt/shared';
import { NotebookFilled, NotebookRegular } from '@fluentui/react-icons';
import { NotesDrawer } from './components/NotesDrawer';

export const notesPanel: SidePanel = {
  id: 'notes',
  title: 'notes.drawer.title',
  icon: { active: <NotebookFilled />, inactive: <NotebookRegular /> },
  side: 'left',
  isAvailable: ({ isAdmin, can }) => isAdmin && can(RolePermission.NavigateScenes),
  render: () => <NotesDrawer />,
};
