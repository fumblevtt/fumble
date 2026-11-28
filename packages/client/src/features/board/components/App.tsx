import { Layers } from '@fumblevtt/shared';
import { makeStyles } from '@fluentui/react-components';
import { useEffect } from 'react';
import { useActiveLayer } from '../stores/activeLayer';
import { BoardSidebar } from './BoardSidebar';
import { BoardWorkspace } from './BoardWorkspace';
import { UserSettingsHost } from '@client/features/user-settings/components/UserSettings';
import { useRoomAudio } from '@client/features/audio/hooks/useRoomAudio';

const LAYER_SHORTCUTS: Partial<Record<string, Layers>> = {
  '1': Layers.Token,
  '2': Layers.GM,
  '3': Layers.Background,
};

const useStyles = makeStyles({
  container: {
    display: 'flex',
    width: '100vw',
    maxWidth: '100vw',
    height: '100vh',
    overflow: 'hidden',
  },
});

export function App() {
  const classes = useStyles();
  const activeLayer = useActiveLayer((state) => state.layer);
  useRoomAudio();

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      const layer = event.ctrlKey ? LAYER_SHORTCUTS[event.key] : undefined;
      if (!layer) return;
      useActiveLayer.getState().setLayer(layer);
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  }, []);

  return (
    <div className={classes.container}>
      <BoardSidebar />
      <BoardWorkspace activeLayer={activeLayer} />
      <UserSettingsHost />
    </div>
  );
}
