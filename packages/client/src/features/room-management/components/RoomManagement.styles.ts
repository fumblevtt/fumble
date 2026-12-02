import { makeStyles, tokens } from '@fluentui/react-components';

/** Shared by the header row and every user row, so the columns line up. */
const ROW_COLUMNS = '32px minmax(0, 1.2fr) minmax(0, 1fr) 148px 32px';
export const COMPACT_QUERY = '(max-width: 600px)';
const COMPACT = `@media ${COMPACT_QUERY}`;

export const useRoomManagementStyles = makeStyles({
  surface: {
    width: '680px',
    maxWidth: 'calc(100vw - 32px)',
  },
  tabs: {
    marginBottom: tokens.spacingVerticalM,
    minWidth: 0,
    overflowX: 'auto',
    scrollbarWidth: 'none',
  },
  // Keeps a tab's DialogContent and DialogActions in DialogBody's grid.
  contents: {
    display: 'contents',
  },
  hidden: {
    display: 'none',
  },
  intro: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    marginBottom: tokens.spacingVerticalL,
  },
  subtitle: {
    display: 'block',
    flex: 1,
    minWidth: 0,
    color: tokens.colorNeutralForeground3,
  },
  header: {
    display: 'grid',
    gridTemplateColumns: ROW_COLUMNS,
    columnGap: tokens.spacingHorizontalS,
    padding: `0 ${tokens.spacingHorizontalS} ${tokens.spacingVerticalXS}`,
    color: tokens.colorNeutralForeground3,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    [COMPACT]: {
      display: 'none',
    },
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    maxHeight: '50vh',
    overflowY: 'auto',
    overflowX: 'hidden',
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalXS,
    // The full-screen dialog scrolls as a whole; a second scroll area inside would trap swipes.
    [COMPACT]: {
      maxHeight: 'none',
    },
  },
  row: {
    display: 'grid',
    gridTemplateColumns: ROW_COLUMNS,
    columnGap: tokens.spacingHorizontalS,
    alignItems: 'start',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    [COMPACT]: {
      gridTemplateColumns: '32px minmax(0, 1fr) 32px',
      gridTemplateAreas: '"avatar name delete" ". password ." ". role ."',
      rowGap: tokens.spacingVerticalS,
      paddingLeft: 0,
      paddingRight: 0,
      borderRadius: 0,
      borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
      '& > :nth-child(1)': { gridArea: 'avatar' },
      '& > :nth-child(2)': { gridArea: 'name' },
      '& > :nth-child(3)': { gridArea: 'password' },
      '& > :nth-child(4)': { gridArea: 'role' },
      '& > :nth-child(5)': { gridArea: 'delete' },
    },
  },
  removedRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    [COMPACT]: {
      paddingLeft: 0,
      paddingRight: 0,
      borderRadius: 0,
      backgroundColor: 'transparent',
      borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
    },
  },
  removedAvatar: {
    flexShrink: 0,
    opacity: 0.5,
  },
  removedText: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    minWidth: 0,
  },
  removedName: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    textDecorationLine: 'line-through',
    color: tokens.colorNeutralForeground3,
  },
  avatarButton: {
    display: 'flex',
    padding: 0,
    border: 'none',
    borderRadius: tokens.borderRadiusCircular,
    background: 'none',
    cursor: 'pointer',
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
  },
  /** Grid cells must be allowed to shrink below the inputs' intrinsic width. */
  cell: {
    minWidth: 0,
  },
  input: {
    minWidth: 0,
    width: '100%',
  },
  dropdown: {
    minWidth: 0,
    width: '100%',
  },
  warningIcon: {
    color: tokens.colorPaletteDarkOrangeForeground1,
    display: 'flex',
  },
  listbox: {
    minWidth: '280px',
  },
  option: {
    display: 'flex',
    flexDirection: 'column',
  },
  optionDescription: {
    color: tokens.colorNeutralForeground3,
  },
  addButton: {
    width: '100%',
    marginTop: tokens.spacingVerticalXS,
    border: `${tokens.strokeWidthThin} dashed ${tokens.colorNeutralStroke1}`,
    color: tokens.colorNeutralForeground2,
  },
  messages: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    marginTop: tokens.spacingVerticalM,
  },
  footerStart: {
    alignSelf: 'center',
  },
  summary: {
    color: tokens.colorNeutralForeground3,
  },
});
