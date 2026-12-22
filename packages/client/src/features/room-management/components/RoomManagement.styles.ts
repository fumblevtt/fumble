import { makeStyles, tokens } from '@fluentui/react-components';

const COMPACT = '@media (max-width: 600px)';
/** Too narrow for two columns beside the navigation: each section stacks its content. */
export const STACKED_QUERY = '(max-width: 900px)';
const STACKED = `@media ${STACKED_QUERY}`;
const STACKED_BESIDE_NAV = '@media (min-width: 601px) and (max-width: 900px)';

export const useRoomManagementStyles = makeStyles({
  // One size for every section, so switching sections never moves the dialog.
  surface: {
    width: '960px',
    maxWidth: 'calc(100vw - 32px)',
    height: 'min(680px, calc(100dvh - 48px))',
    padding: 0,
    overflow: 'hidden',
  },
  shell: {
    position: 'relative',
    display: 'grid',
    gridTemplateColumns: '248px minmax(0, 1fr)',
    height: '100%',
    [COMPACT]: {
      gridTemplateColumns: 'minmax(0, 1fr)',
      gridTemplateRows: 'auto minmax(0, 1fr)',
    },
  },

  nav: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalM}`,
    backgroundColor: tokens.colorNeutralBackground2,
    borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    minWidth: 0,
    [COMPACT]: {
      padding: `0 0 ${tokens.spacingVerticalS}`,
      gap: tokens.spacingVerticalS,
      backgroundColor: 'transparent',
      borderRight: 'none',
      borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    },
  },
  navHeader: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    padding: `0 ${tokens.spacingHorizontalM}`,
    minWidth: 0,
    [COMPACT]: { padding: `0 48px 0 0` },
  },
  navTitle: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground3,
  },
  roomName: {
    overflowWrap: 'anywhere',
  },
  // Everywhere in the dialog, as people look for it before they look for users.
  invite: {
    marginTop: tokens.spacingVerticalS,
    alignSelf: 'flex-start',
  },
  navItems: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    // Side by side on phones, each section a column with its icon over its name.
    [COMPACT]: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    minHeight: '36px',
    padding: `0 ${tokens.spacingHorizontalM}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground2,
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.colorNeutralBackground1Hover },
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '-2px' },
    [COMPACT]: {
      position: 'relative',
      flex: '1 1 auto',
      flexDirection: 'column',
      justifyContent: 'center',
      gap: tokens.spacingVerticalXXS,
      minHeight: '52px',
      padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalXXS}`,
      fontSize: tokens.fontSizeBase200,
      textAlign: 'center',
    },
  },
  navItemActive: {
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontWeight: tokens.fontWeightSemibold,
    ':hover': { backgroundColor: tokens.colorBrandBackground2Hover },
  },
  navIcon: { display: 'flex' },
  navLabel: {
    flex: 1,
    whiteSpace: 'nowrap',
    [COMPACT]: { flex: 'none' },
  },
  navDot: {
    [COMPACT]: {
      position: 'absolute',
      top: tokens.spacingVerticalXS,
      right: tokens.spacingHorizontalS,
    },
  },
  dirtyDot: {
    flexShrink: 0,
    width: '8px',
    height: '8px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorPaletteDarkOrangeBackground3,
  },

  main: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    minHeight: 0,
  },
  close: {
    position: 'absolute',
    top: tokens.spacingVerticalL,
    right: tokens.spacingHorizontalL,
    zIndex: 1,
    [COMPACT]: { top: 0, right: 0 },
  },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
  },
  hidden: { display: 'none' },
  footer: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalXXL}`,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    [COMPACT]: { padding: `${tokens.spacingVerticalM} 0 0` },
  },
  footerStatus: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
    color: tokens.colorNeutralForeground2,
  },
  footerActions: {
    display: 'flex',
    gap: tokens.spacingHorizontalS,
    marginLeft: 'auto',
  },

  // A section: its title and actions, then what scrolls.
  sectionHeader: {
    display: 'flex',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalXL} 72px ${tokens.spacingVerticalM} ${tokens.spacingHorizontalXXL}`,
    [COMPACT]: { padding: `${tokens.spacingVerticalM} 0` },
    [STACKED_BESIDE_NAV]: { paddingRight: tokens.spacingHorizontalXXL },
  },
  sectionText: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    flex: '1 1 240px',
    minWidth: 0,
    // Clear of the close button, which the actions below may pass.
    [STACKED_BESIDE_NAV]: { flexBasis: '100%', paddingRight: '48px' },
  },
  sectionTitle: { margin: 0 },
  sectionSubtitle: { color: tokens.colorNeutralForeground3 },
  sectionActions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
  },
  sectionBody: {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalXXL} ${tokens.spacingVerticalXL}`,
    [COMPACT]: { padding: `${tokens.spacingVerticalXS} 0 ${tokens.spacingVerticalL}` },
  },
  sectionBodyFlush: {
    flex: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
  },

  // Users: the list beside the selected user.
  users: {
    flex: 1,
    minHeight: 0,
    display: 'grid',
    gridTemplateColumns: '260px minmax(0, 1fr)',
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    [STACKED]: {
      gridTemplateColumns: 'minmax(0, 1fr)',
      gridTemplateRows: 'auto auto',
      overflowY: 'auto',
    },
  },
  userList: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    padding: tokens.spacingHorizontalS,
    overflowY: 'auto',
    borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    [COMPACT]: { padding: `${tokens.spacingVerticalS} 0` },
    [STACKED]: {
      overflowY: 'visible',
      borderRight: 'none',
      borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    },
  },
  userItem: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: tokens.fontFamilyBase,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.colorNeutralBackground1Hover },
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '-2px' },
  },
  userItemActive: {
    backgroundColor: tokens.colorBrandBackground2,
    ':hover': { backgroundColor: tokens.colorBrandBackground2Hover },
  },
  userItemText: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minWidth: 0,
  },
  truncate: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  removedName: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    textDecorationLine: 'line-through',
    color: tokens.colorNeutralForeground3,
  },
  muted: { color: tokens.colorNeutralForeground3 },
  statusIcon: { display: 'flex', flexShrink: 0, color: tokens.colorNeutralForeground3 },
  warningIcon: {
    display: 'flex',
    flexShrink: 0,
    color: tokens.colorPaletteDarkOrangeForeground1,
  },
  detail: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalXXL}`,
    overflowY: 'auto',
    minWidth: 0,
    // It scrolls instead: shrunk, a message bar's text would spill out of it.
    '& > *': { flexShrink: 0 },
    [COMPACT]: { padding: `${tokens.spacingVerticalL} 0` },
    [STACKED]: { overflowY: 'visible' },
  },
  detailHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    minWidth: 0,
  },
  passwordRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
  danger: { color: tokens.colorPaletteRedForeground1 },
  avatarButton: {
    display: 'flex',
    padding: 0,
    border: 'none',
    borderRadius: tokens.borderRadiusCircular,
    background: 'none',
    cursor: 'pointer',
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
  },
  input: { minWidth: 0, width: '100%' },
  option: { display: 'flex', flexDirection: 'column' },
  optionDescription: { color: tokens.colorNeutralForeground3 },
  messages: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
  },
});
