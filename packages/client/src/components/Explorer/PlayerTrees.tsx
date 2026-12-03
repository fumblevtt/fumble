import { Avatar, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { AvatarProps } from '@fluentui/react-components';
import { ChevronRightRegular } from '@fluentui/react-icons';
import { type HTMLAttributes, type ReactNode, useId, useState } from 'react';
import { ContextMenu, type ContextMenuPosition } from './ContextMenu';
import { ExplorerSection } from './Explorer';
import { DROP_TARGET_BACKGROUND } from './TreeRow';

const useStyles = makeStyles({
  player: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '22px',
    '&:has([data-explorer-root-drop])': {
      backgroundImage: DROP_TARGET_BACKGROUND,
      outline: `1px solid ${tokens.colorBrandStroke1}`,
      outlineOffset: '-1px',
    },
    '& [data-explorer-root-drop]': { backgroundImage: 'none', boxShadow: 'none' },
  },
  menuItems: { display: 'contents' },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    width: '100%',
    height: '22px',
    flexShrink: 0,
    boxSizing: 'border-box',
    paddingLeft: '8px',
    paddingRight: tokens.spacingHorizontalS,
    border: 'none',
    background: 'none',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: '13px',
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.colorSubtleBackgroundHover },
    ':focus-visible': {
      outlineWidth: '1px',
      outlineStyle: 'solid',
      outlineColor: tokens.colorBrandStroke1,
      outlineOffset: '-1px',
    },
  },
  twistie: {
    display: 'flex',
    flexShrink: 0,
    fontSize: '16px',
    color: tokens.colorNeutralForeground2,
    transitionProperty: 'transform',
    transitionDuration: tokens.durationFaster,
  },
  open: { transform: 'rotate(90deg)' },
  name: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  count: {
    flexShrink: 0,
    whiteSpace: 'nowrap',
    fontSize: '12px',
    color: tokens.colorNeutralForeground3,
  },
  empty: { color: tokens.colorNeutralForeground3 },
});

export type PlayerAvatar = Pick<AvatarProps, 'name' | 'color' | 'image' | 'initials'>;

export function PlayerTreesSection({
  title,
  searching,
  dropZone,
  children,
}: {
  title: string;
  searching: boolean;
  dropZone?: HTMLAttributes<HTMLDivElement>;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <ExplorerSection
      title={title}
      open={open || searching}
      onOpenChange={setOpen}
      dropZone={{ ...dropZone, onDragEnter: () => setOpen(true) }}
    >
      {children}
    </ExplorerSection>
  );
}

export function PlayerTreeBlock({
  name,
  avatar,
  count,
  empty,
  searching,
  dropZone,
  menu,
  children,
}: {
  name: string;
  avatar: PlayerAvatar;
  count: string;
  empty: boolean;
  searching: boolean;
  dropZone?: HTMLAttributes<HTMLDivElement>;
  menu?: ReactNode;
  children: ReactNode;
}) {
  const classes = useStyles();
  const [open, setOpen] = useState(true);
  const expanded = open || searching;
  const bodyId = useId();
  const [menuPosition, setMenuPosition] = useState<ContextMenuPosition | null>(null);
  return (
    <div
      {...dropZone}
      className={classes.player}
      data-player-tree={name}
    >
      <button
        type="button"
        className={mergeClasses(classes.row, empty && classes.empty)}
        aria-expanded={expanded}
        aria-controls={bodyId}
        onClick={() => setOpen(!open)}
        onContextMenu={(event) => {
          if (!menu) return;
          event.preventDefault();
          setMenuPosition({ x: event.clientX, y: event.clientY });
        }}
      >
        <span className={mergeClasses(classes.twistie, expanded && classes.open)}>
          <ChevronRightRegular />
        </span>
        <Avatar
          size={16}
          {...avatar}
        />
        <span className={classes.name}>{name}</span>
        <span className={classes.count}>{count}</span>
      </button>
      <div
        id={bodyId}
        hidden={!expanded}
      >
        {children}
      </div>
      {menu && (
        <ContextMenu
          position={menuPosition}
          onClose={() => setMenuPosition(null)}
        >
          <div
            className={classes.menuItems}
            onClick={() => setOpen(true)}
          >
            {menu}
          </div>
        </ContextMenu>
      )}
    </div>
  );
}
