import { makeStyles, tokens } from '@fluentui/react-components';

const GRID_LINE = tokens.colorNeutralStroke2;
const GRID_SIZE = '24px';

export const useRoomCardStyles = makeStyles({
  card: {
    width: '100%',
    height: '100%',
  },
  cover: {
    position: 'relative',
    aspectRatio: '16 / 9',
    overflow: 'hidden',
    backgroundColor: tokens.colorNeutralBackground3,
  },
  coverImage: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
  },
  pattern: {
    position: 'absolute',
    inset: 0,
    backgroundImage: [
      `radial-gradient(ellipse at center, transparent 30%, ${tokens.colorNeutralBackground3} 85%)`,
      `linear-gradient(${GRID_LINE} 1px, transparent 1px)`,
      `linear-gradient(90deg, ${GRID_LINE} 1px, transparent 1px)`,
    ].join(', '),
    backgroundSize: `100% 100%, ${GRID_SIZE} ${GRID_SIZE}, ${GRID_SIZE} ${GRID_SIZE}`,
    backgroundPosition: 'center',
  },
  name: {
    margin: 0,
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    overflowWrap: 'anywhere',
  },
  details: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    marginTop: tokens.spacingVerticalXXS,
  },
  detail: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    color: tokens.colorNeutralForeground3,
  },
  description: {
    margin: 0,
    color: tokens.colorNeutralForeground2,
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  dangerItem: {
    color: tokens.colorPaletteRedForeground1,
    ':hover': {
      color: tokens.colorPaletteRedForeground1,
    },
  },
});
