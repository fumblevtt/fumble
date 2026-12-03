import {
  FlatTreeItem,
  type FlatTreeItemProps,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import { ChevronRightRegular } from '@fluentui/react-icons';
import type { HTMLAttributes, ReactNode, Ref } from 'react';

export const TREE_INDENT = 8;
const TWISTIE_SIZE = 16;

const DROP_TARGET_COLOR = `color-mix(in srgb, ${tokens.colorBrandBackground} 18%, transparent)`;
export const DROP_TARGET_BACKGROUND = `linear-gradient(${DROP_TARGET_COLOR}, ${DROP_TARGET_COLOR})`;
const DROP_TARGET_STRONG = `color-mix(in srgb, ${tokens.colorBrandBackground} 32%, transparent)`;

export const treeVars = {
  guides: '--explorer-tree-guides',
} as const;

const useStyles = makeStyles({
  item: {
    ':focus': {
      outlineWidth: '1px',
      outlineStyle: 'solid',
      outlineColor: tokens.colorBrandStroke1,
      outlineOffset: '-1px',
    },
    ':focus-visible': {
      outlineWidth: '1px',
      outlineStyle: 'solid',
      outlineColor: tokens.colorBrandStroke1,
      outlineOffset: '-1px',
    },
  },
  row: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    height: '22px',
    boxSizing: 'border-box',
    paddingRight: tokens.spacingHorizontalS,
    fontSize: '13px',
    lineHeight: '22px',
    color: tokens.colorNeutralForeground1,
    userSelect: 'none',
    ':hover': {
      backgroundColor: tokens.colorSubtleBackgroundHover,
    },
  },
  current: {
    backgroundColor: tokens.colorSubtleBackgroundSelected,
  },
  cut: {
    opacity: 0.5,
  },
  selected: {
    backgroundColor: tokens.colorNeutralBackground1Selected,
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Selected,
    },
  },
  dropTarget: {
    backgroundImage: DROP_TARGET_BACKGROUND,
  },
  dropTargetFolder: {
    backgroundImage: `linear-gradient(${DROP_TARGET_STRONG}, ${DROP_TARGET_STRONG})`,
    boxShadow: `inset 0 0 0 1px ${tokens.colorBrandStroke1}`,
  },
  guide: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '1px',
    backgroundColor: tokens.colorNeutralStroke1,
    opacity: `var(${treeVars.guides}, 0)`,
    transitionProperty: 'opacity',
    transitionDuration: tokens.durationNormal,
    pointerEvents: 'none',
  },
  activeGuide: {
    backgroundColor: tokens.colorNeutralForeground3,
    opacity: 1,
  },
  twistie: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: `${TWISTIE_SIZE}px`,
    height: `${TWISTIE_SIZE}px`,
    fontSize: `${TWISTIE_SIZE}px`,
    color: tokens.colorNeutralForeground2,
    transitionProperty: 'transform',
    transitionDuration: tokens.durationFaster,
  },
  open: {
    transform: 'rotate(90deg)',
  },
  icon: {
    display: 'flex',
    flexShrink: 0,
    marginRight: '6px',
    fontSize: '16px',
    color: tokens.colorNeutralForeground2,
  },
  content: {
    display: 'flex',
    flex: 1,
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    minWidth: 0,
  },
  description: {
    flexShrink: 100,
    minWidth: 0,
    marginLeft: 'auto',
    paddingLeft: tokens.spacingHorizontalXS,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: '12px',
    color: tokens.colorNeutralForeground3,
  },
  fixedDescription: { flexShrink: 0 },
  badge: {
    flexShrink: 0,
    marginLeft: 'auto',
    padding: '0 5px',
    borderRadius: tokens.borderRadiusSmall,
    fontSize: tokens.fontSizeBase100,
    fontWeight: tokens.fontWeightBold,
    lineHeight: '16px',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    whiteSpace: 'nowrap',
    backgroundColor: tokens.colorStatusWarningBackground1,
    color: tokens.colorStatusWarningForeground3,
  },
});

export const useRenameInputStyles = makeStyles({
  input: {
    flex: 1,
    minWidth: 0,
    height: '20px',
    boxSizing: 'border-box',
    paddingLeft: '2px',
    paddingRight: '2px',
    fontSize: 'inherit',
    fontFamily: 'inherit',
    color: 'inherit',
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.border('1px', 'solid', tokens.colorBrandStroke1),
    borderRadius: 0,
    outlineStyle: 'none',
  },
});

export const focusNameInput = (input: HTMLInputElement | null) => input?.focus();
export const focusAndSelectNameInput = (input: HTMLInputElement | null) => {
  input?.focus();
  input?.select();
};

export type TreeRowProps = Omit<FlatTreeItemProps, 'itemType' | 'aria-level' | 'children'> & {
  ref?: Ref<HTMLDivElement>;
  level: number;
  indent?: number;
  isFolder: boolean;
  open?: boolean;
  icon: ReactNode;
  current?: boolean;
  selected?: boolean;
  cut?: boolean;
  dropTarget?: boolean;
  dropTargetFolder?: boolean;
  activeGuideLevel?: number;
  rowProps?: HTMLAttributes<HTMLDivElement> & { draggable?: boolean };
  description?: string;
  fixedDescription?: boolean;
  badge?: string;
  stickyLabel?: string;
  children: ReactNode;
};

export function TreeRow({
  level,
  indent = 0,
  isFolder,
  open = false,
  icon,
  current = false,
  selected = false,
  cut = false,
  dropTarget = false,
  dropTargetFolder = false,
  activeGuideLevel,
  rowProps,
  description,
  fixedDescription = false,
  badge,
  stickyLabel,
  className,
  children,
  ...itemProps
}: TreeRowProps) {
  const classes = useStyles();

  return (
    <FlatTreeItem
      {...itemProps}
      itemType={isFolder ? 'branch' : 'leaf'}
      aria-level={level}
      className={mergeClasses(classes.item, className)}
    >
      <div
        {...rowProps}
        className={mergeClasses(
          classes.row,
          current && classes.current,
          selected && classes.selected,
          cut && classes.cut,
          dropTarget && classes.dropTarget,
          dropTargetFolder && classes.dropTargetFolder,
          rowProps?.className,
        )}
        style={{ paddingLeft: (level + indent) * TREE_INDENT, ...rowProps?.style }}
        data-explorer-row=""
        data-explorer-value={itemProps.value == null ? undefined : String(itemProps.value)}
        data-explorer-parent={
          itemProps.parentValue == null ? undefined : String(itemProps.parentValue)
        }
        data-explorer-level={level}
        data-explorer-folder={isFolder ? 'true' : undefined}
        data-explorer-open={isFolder && open ? 'true' : undefined}
        data-explorer-name={stickyLabel}
      >
        {Array.from({ length: level - 1 + indent }, (_, index) => (
          <span
            key={index}
            className={mergeClasses(
              classes.guide,
              index + 1 - indent === activeGuideLevel && classes.activeGuide,
            )}
            style={{ left: (index + 1) * TREE_INDENT + TWISTIE_SIZE / 2 }}
          />
        ))}
        <span className={mergeClasses(classes.twistie, open && classes.open)}>
          {isFolder ? <ChevronRightRegular /> : null}
        </span>
        <span className={classes.icon}>{icon}</span>
        <div className={classes.content}>
          {children}
          {badge && <span className={classes.badge}>{badge}</span>}
          {description && !badge && (
            <span
              className={mergeClasses(
                classes.description,
                fixedDescription && classes.fixedDescription,
              )}
            >
              {description}
            </span>
          )}
        </div>
      </div>
    </FlatTreeItem>
  );
}
