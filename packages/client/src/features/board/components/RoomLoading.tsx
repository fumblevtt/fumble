import {
  makeStyles,
  mergeClasses,
  Skeleton,
  SkeletonItem,
  Spinner,
  tokens,
} from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

/** As drawback decides: a board at most 640px wide, next to the two 41px rails, is compact. */
const COMPACT = '@media (max-width: 722px), (pointer: coarse) and (max-height: 500px)';
const RAIL = '40px';
const TAB_BAR = '35px';
/** The panels the left rail opens, and the room actions under them. */
const PANELS = 6;
const ACTIONS = 4;

const useStyles = makeStyles({
  room: {
    display: 'flex',
    height: '100dvh',
    overflow: 'hidden',
    backgroundColor: tokens.colorNeutralBackground1,
  },
  rail: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexShrink: 0,
    width: RAIL,
    boxSizing: 'content-box',
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    backgroundColor: tokens.colorNeutralBackground3,
  },
  left: { borderRight: `1px solid ${tokens.colorNeutralStroke2}` },
  right: { justifyContent: 'flex-start', borderLeft: `1px solid ${tokens.colorNeutralStroke2}` },
  icons: { display: 'flex', flexDirection: 'column', gap: '20px' },
  icon: { width: '20px', height: '20px' },
  scene: { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minWidth: 0 },
  tabs: {
    display: 'flex',
    alignItems: 'center',
    flexShrink: 0,
    height: TAB_BAR,
    paddingLeft: tokens.spacingHorizontalM,
    boxSizing: 'border-box',
    backgroundColor: tokens.colorNeutralBackground3,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  tab: { width: '96px', height: '14px' },
  board: { position: 'relative', flex: '1 1 auto' },
  // Where drawback puts its tools: on top, or docked at the bottom on phones.
  toolbar: {
    position: 'absolute',
    top: '12px',
    left: '50%',
    transform: 'translateX(-50%)',
    width: 'min(504px, calc(100% - 140px))',
    height: '42px',
    borderRadius: tokens.borderRadiusLarge,
    [COMPACT]: {
      top: 'auto',
      bottom: '12px',
      width: 'min(272px, calc(100% - 24px))',
      height: '44px',
    },
  },
  corner: {
    position: 'absolute',
    width: '36px',
    height: '36px',
    borderRadius: tokens.borderRadiusMedium,
  },
  menu: { top: '12px', left: '12px' },
  layers: { top: '12px', right: '12px' },
  zoom: {
    bottom: '12px',
    left: '12px',
    width: '96px',
    [COMPACT]: { display: 'none' },
  },
  // What is loading, said in words: the frame alone does not tell.
  status: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
});

/**
 * The room's frame while it connects: rails, the scene tab, the board's tools, and what is
 * happening. A popped out board has no rails.
 */
export function RoomLoading({ standalone = false }: { standalone?: boolean }) {
  const classes = useStyles();
  const { t } = useTranslation();
  const icons = (count: number) => (
    <div className={classes.icons}>
      {Array.from({ length: count }, (_, index) => (
        <SkeletonItem
          key={index}
          shape="square"
          className={classes.icon}
        />
      ))}
    </div>
  );

  return (
    <div
      className={classes.room}
      aria-busy="true"
      data-testid="room-loading"
    >
      {!standalone && (
        <Skeleton
          className={mergeClasses(classes.rail, classes.left)}
          aria-hidden
        >
          {icons(PANELS)}
          {icons(ACTIONS)}
        </Skeleton>
      )}
      <div className={classes.scene}>
        <Skeleton
          className={classes.tabs}
          aria-hidden
        >
          <SkeletonItem className={classes.tab} />
        </Skeleton>
        <div className={classes.board}>
          <Skeleton aria-hidden>
            <SkeletonItem className={mergeClasses(classes.corner, classes.menu)} />
            <SkeletonItem
              className={classes.toolbar}
              data-part="toolbar"
            />
            <SkeletonItem className={mergeClasses(classes.corner, classes.layers)} />
            <SkeletonItem className={mergeClasses(classes.corner, classes.zoom)} />
          </Skeleton>
          <div className={classes.status}>
            <Spinner
              size="small"
              label={t('routes.room.connecting')}
              role="status"
            />
          </div>
        </div>
      </div>
      {!standalone && (
        <Skeleton
          className={mergeClasses(classes.rail, classes.right)}
          aria-hidden
        >
          {icons(1)}
        </Skeleton>
      )}
    </div>
  );
}
