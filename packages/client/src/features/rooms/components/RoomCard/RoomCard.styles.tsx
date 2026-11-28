import { makeStyles, tokens } from '@fluentui/react-components';

export const useRoomCardStyles = makeStyles({
  card: {
    width: '100%',
    height: 'fit-content',
  },
  placeholder: {
    fontSize: '6rem',
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground4,
  },
  name: {
    margin: 0,
  },
  caption: {
    color: tokens.colorNeutralForeground3,
  },
  description: {
    margin: 0,
  },
  dangerItem: {
    color: tokens.colorPaletteRedForeground1,
    ':hover': {
      color: tokens.colorPaletteRedForeground1,
    },
  },
});
