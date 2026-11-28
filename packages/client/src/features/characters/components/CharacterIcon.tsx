import { makeStyles, tokens } from '@fluentui/react-components';
import {
  DocumentPersonRegular,
  FolderOpenRegular,
  FolderRegular,
  WarningFilled,
} from '@fluentui/react-icons';
import type { CharacterEntry } from '../api/characters';

const useStyles = makeStyles({ warning: { color: tokens.colorStatusWarningForeground1 } });

export function CharacterIcon({ entry, open }: { entry: CharacterEntry; open: boolean }) {
  const classes = useStyles();
  if (entry.isFolder) return open ? <FolderOpenRegular /> : <FolderRegular />;
  if (entry.disabled) return <WarningFilled className={classes.warning} />;
  return <DocumentPersonRegular />;
}
