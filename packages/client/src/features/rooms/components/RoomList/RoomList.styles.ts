import { createFocusOutlineStyle, makeStyles, tokens } from '@fluentui/react-components';

const COLUMNS = '96px minmax(0, 1fr) 200px 160px 40px';
// By the list's own width, not the screen's: next to the sidebar on a tablet, the table's fixed
// columns leave no room for the name.
const COMPACT = '@container room-list (max-width: 640px)';

export const useRoomListStyles = makeStyles({
  list: {
    containerName: 'room-list',
    containerType: 'inline-size',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    overflow: 'hidden',
  },
  header: {
    display: 'grid',
    gridTemplateColumns: COLUMNS,
    columnGap: tokens.spacingHorizontalL,
    alignItems: 'center',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground3,
    [COMPACT]: {
      display: 'none',
    },
  },
  row: {
    display: 'grid',
    gridTemplateColumns: COLUMNS,
    columnGap: tokens.spacingHorizontalL,
    alignItems: 'center',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    cursor: 'pointer',
    ':not(:last-child)': {
      borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
    },
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    [COMPACT]: {
      gridTemplateColumns: '88px minmax(0, 1fr) 40px',
      padding: tokens.spacingHorizontalS,
    },
  },
  thumbnail: {
    borderRadius: tokens.borderRadiusMedium,
  },
  main: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    minWidth: 0,
  },
  name: {
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightSemibold,
    textDecorationLine: 'none',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    borderRadius: tokens.borderRadiusSmall,
    ...createFocusOutlineStyle(),
  },
  description: {
    color: tokens.colorNeutralForeground3,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  mobileMeta: {
    display: 'none',
    color: tokens.colorNeutralForeground3,
    [COMPACT]: {
      display: 'block',
    },
  },
  cell: {
    color: tokens.colorNeutralForeground2,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    [COMPACT]: {
      display: 'none',
    },
  },
  when: { whiteSpace: 'normal' },
  soon: {
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
  },
  empty: {
    color: tokens.colorNeutralForeground4,
  },
});
