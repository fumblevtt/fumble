import {
  Button,
  DrawerBody,
  FlatTree,
  Menu,
  MenuList,
  MenuPopover,
  MenuTrigger,
  SearchBox,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowUploadRegular,
  ChevronRightRegular,
  ErrorCircleRegular,
  FolderOpenRegular,
} from '@fluentui/react-icons';
import { useDrawerStore } from '@client/stores/drawer';
import {
  Children,
  type CSSProperties,
  Fragment,
  type HTMLAttributes,
  type KeyboardEvent,
  isValidElement,
  type ReactElement,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Sash } from '@client/components/Sash';
import { ContextMenu, type ContextMenuPosition } from './ContextMenu';
import {
  getStickyFolders,
  STICKY_ROW_HEIGHT,
  type StickyFolder,
  type StickyTreeItem,
} from './tree';
import { MIN_PANE_HEIGHT, type Pane, resizePanes } from './panes';
import { DROP_TARGET_BACKGROUND, TREE_INDENT, treeVars } from './TreeRow';

const ACTIONS_DISPLAY = '--explorer-actions';
const TOUCH = '@media (hover: none)';
const TOUCH_TARGET = '32px';

const touchActions = {
  [ACTIONS_DISPLAY]: 'flex',
  '& [data-explorer-actions] button': { minWidth: TOUCH_TARGET, height: TOUCH_TARGET },
};

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    [ACTIONS_DISPLAY]: 'none',
    ':hover': { [ACTIONS_DISPLAY]: 'flex' },
    ':focus-within': { [ACTIONS_DISPLAY]: 'flex' },
    ':has([data-explorer-actions] [aria-expanded="true"])': { [ACTIONS_DISPLAY]: 'flex' },
    [TOUCH]: touchActions,
  },
  header: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexShrink: 0,
    alignItems: 'center',
    height: '35px',
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalS,
    transitionProperty: 'box-shadow',
    transitionDuration: tokens.durationFaster,
  },
  headerScrolled: { boxShadow: `0 6px 6px -6px ${tokens.colorNeutralShadowKey}` },
  title: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: '11px',
    fontWeight: tokens.fontWeightSemibold,
    textTransform: 'uppercase',
    color: tokens.colorNeutralForeground2,
  },
  actions: { display: `var(${ACTIONS_DISPLAY})`, gap: '2px' },
  search: {
    flexShrink: 0,
    paddingRight: tokens.spacingHorizontalM,
    paddingBottom: tokens.spacingVerticalXS,
    paddingLeft: tokens.spacingHorizontalM,
  },
  searchInput: { width: '100%', maxWidth: 'none' },
  searchCount: {
    flexShrink: 0,
    whiteSpace: 'nowrap',
    fontSize: tokens.fontSizeBase100,
    color: tokens.colorNeutralForeground3,
  },
  message: {
    flexShrink: 0,
    paddingTop: tokens.spacingVerticalS,
    paddingRight: tokens.spacingHorizontalM,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM,
    color: tokens.colorNeutralForeground3,
  },
  scrollArea: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
    overflowX: 'hidden',
    overflowY: 'auto',
    '&:has(> [data-explorer-empty]):has([data-explorer-root-drop])': {
      backgroundImage: DROP_TARGET_BACKGROUND,
      boxShadow: `inset 0 0 0 1px ${tokens.colorBrandStroke1}`,
    },
    '&:has(> [data-explorer-empty]) [data-explorer-root-drop]': {
      backgroundImage: 'none',
      boxShadow: 'none',
    },
  },
  section: {
    display: 'flex',
    flexDirection: 'column',
    flex: '1 1 auto',
    minHeight: 0,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    [ACTIONS_DISPLAY]: 'none',
    ':hover': { [ACTIONS_DISPLAY]: 'flex' },
    ':focus-within': { [ACTIONS_DISPLAY]: 'flex' },
    [TOUCH]: touchActions,
  },
  sectionFirst: { borderTop: 'none' },
  sectionDroppable: {
    '&:has([data-explorer-root-drop]) > [data-explorer-section-header]': {
      backgroundImage: DROP_TARGET_BACKGROUND,
      outline: `1px solid ${tokens.colorBrandStroke1}`,
      outlineOffset: '-1px',
    },
  },
  sectionTitle: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  sectionSummary: {
    paddingBottom: tokens.spacingVerticalXS,
    paddingLeft: '14px',
    paddingRight: tokens.spacingHorizontalS,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  sectionCount: {
    flexShrink: 0,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalXS,
    whiteSpace: 'nowrap',
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  sectionHeaderRow: {
    display: 'flex',
    alignItems: 'center',
    flexShrink: 0,
    height: '22px',
    paddingRight: tokens.spacingHorizontalS,
  },
  panes: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
    overflowX: 'hidden',
    overflowY: 'auto',
    '& > [role="separator"]': { visibility: 'hidden' },
    '& > div:has(> section:not([data-collapsed])) ~ [role="separator"]:has(~ div > section:not([data-collapsed]))':
      { visibility: 'visible' },
  },
  pane: {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 1,
    minHeight: `${MIN_PANE_HEIGHT}px`,
    ':has(> [data-collapsed])': {
      flexGrow: '0 !important',
      flexShrink: 0,
      flexBasis: 'auto !important',
      minHeight: 0,
    },
  },
  fitMessage: {
    ':has(> :not([data-collapsed]) [data-explorer-message])': {
      minHeight: 'auto',
      maxHeight: 'none !important',
    },
    '& > section:not([data-collapsed]):has([data-explorer-message])': {
      flexShrink: 0,
      minHeight: `${MIN_PANE_HEIGHT}px`,
    },
    '& [data-explorer-scroll]:has(> [data-explorer-message])': {
      flexShrink: 0,
      minHeight: 'auto',
      overflowY: 'visible',
    },
  },
  topSection: {
    flex: 'none',
    maxHeight: '45%',
    borderTop: 'none',
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalXS,
    marginBottom: tokens.spacingVerticalS,
  },
  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '2px',
    flex: 1,
    minWidth: 0,
    height: '22px',
    paddingLeft: '2px',
    border: 'none',
    background: 'none',
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontSize: '11px',
    fontWeight: tokens.fontWeightSemibold,
    textTransform: 'uppercase',
    color: tokens.colorNeutralForeground1,
    ':focus-visible': {
      outlineWidth: '1px',
      outlineStyle: 'solid',
      outlineColor: tokens.colorBrandStroke1,
      outlineOffset: '-1px',
    },
  },
  chevron: {
    display: 'flex',
    flexShrink: 0,
    fontSize: '16px',
    transitionProperty: 'transform',
    transitionDuration: tokens.durationFaster,
  },
  chevronOpen: { transform: 'rotate(90deg)' },
  sectionBody: { flexGrow: 1, minHeight: 0, overflowX: 'hidden', overflowY: 'auto' },
  sectionBodyFlush: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    minHeight: 0,
    '&[hidden]': { display: 'none' },
  },
  empty: {
    containerType: 'inline-size',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalXXL,
    paddingRight: tokens.spacingHorizontalM,
    paddingBottom: tokens.spacingVerticalL,
    paddingLeft: tokens.spacingHorizontalM,
    textAlign: 'center',
  },
  emptyIcon: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: '48px',
    height: '48px',
    marginBottom: tokens.spacingVerticalXS,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontSize: '24px',
  },
  emptyTitle: {
    margin: 0,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: 'anywhere',
  },
  emptyBody: {
    margin: 0,
    maxWidth: '260px',
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  cards: {
    display: 'flex',
    flexDirection: 'column',
    alignSelf: 'stretch',
    gap: tokens.spacingVerticalSNudge,
    marginTop: tokens.spacingVerticalS,
  },
  card: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalMNudge,
    width: '100%',
    minWidth: 0,
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalMNudge}`,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      ...shorthands.borderColor(tokens.colorNeutralStroke1Hover),
    },
    ':focus-visible': {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '1px',
    },
  },
  cardIcon: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: '28px',
    height: '28px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontSize: '16px',
  },
  cardText: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 },
  cardLabel: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: 'anywhere',
  },
  cardDescription: {
    fontSize: tokens.fontSizeBase100,
    color: tokens.colorNeutralForeground3,
    '@container (max-width: 200px)': { display: 'none' },
  },
  cardChevron: { flexShrink: 0, fontSize: '14px', color: tokens.colorNeutralForeground3 },
  links: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: tokens.spacingHorizontalL,
  },
  link: { color: tokens.colorBrandForegroundLink },
  dropZone: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: '2px',
    marginTop: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalMNudge,
    border: `1px dashed ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusLarge,
    background: 'none',
    color: tokens.colorNeutralForeground3,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    cursor: 'pointer',
    ':hover': {
      ...shorthands.borderColor(tokens.colorBrandStroke1),
      color: tokens.colorNeutralForeground2,
    },
    ':focus-visible': {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '1px',
    },
  },
  dropZoneIcon: { fontSize: '16px' },
  dropZoneTitle: { color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },
  dropZoneChoose: { color: tokens.colorBrandForegroundLink, fontWeight: tokens.fontWeightSemibold },
  error: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalS,
    marginTop: tokens.spacingVerticalXS,
    marginRight: tokens.spacingHorizontalM,
    marginBottom: tokens.spacingVerticalXS,
    marginLeft: '20px',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorStatusDangerBackground1,
    color: tokens.colorStatusDangerForeground1,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  errorIcon: { flexShrink: 0, fontSize: '16px' },
  errorText: { flex: 1, minWidth: 0, overflowWrap: 'anywhere' },
});

export const useExplorerTreeStyles = makeStyles({
  treeContainer: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 0,
  },
  tree: {
    flexGrow: 1,
    flexShrink: 0,
    rowGap: 0,
    ':hover': { [treeVars.guides]: '1' },
    ':focus-within': {
      [treeVars.guides]: '1',
    },
  },
  dropTarget: {
    backgroundImage: DROP_TARGET_BACKGROUND,
    boxShadow: `inset 0 0 0 1px ${tokens.colorBrandStroke1}`,
  },
  sticky: {
    position: 'sticky',
    top: 0,
    zIndex: 1,
    height: '0px',
    pointerEvents: 'none',
  },
  stickyRows: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: `0 4px 6px -6px ${tokens.colorNeutralShadowKey}`,
  },
  stickyRow: {
    display: 'flex',
    alignItems: 'center',
    height: `${STICKY_ROW_HEIGHT}px`,
    boxSizing: 'border-box',
    paddingRight: tokens.spacingHorizontalS,
    fontSize: '13px',
    lineHeight: '22px',
    color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  stickyTwistie: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: '16px',
    height: '16px',
    fontSize: '16px',
    color: tokens.colorNeutralForeground2,
    transform: 'rotate(90deg)',
  },
  stickyIcon: {
    display: 'flex',
    flexShrink: 0,
    marginRight: '6px',
    fontSize: '16px',
    color: tokens.colorNeutralForeground2,
  },
  stickyName: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});

export function ExplorerMessage({ children }: { children: ReactNode }) {
  const classes = useStyles();
  return (
    <p
      className={classes.message}
      data-explorer-message=""
    >
      {children}
    </p>
  );
}

export function openSectionsAround(element: Element) {
  for (let body = element.closest('[hidden][id]'); body;) {
    const toggle = document.querySelector<HTMLElement>(
      `[aria-controls="${CSS.escape(body.id)}"][aria-expanded="false"]`,
    );
    flushSync(() => toggle?.click());
    body = body.parentElement?.closest('[hidden][id]') ?? null;
  }
}

export function revealTreeRow(
  tree: HTMLElement | null,
  attribute: string,
  key: string,
  focus = true,
) {
  const frame = requestAnimationFrame(() => {
    const row = tree?.querySelector<HTMLElement>(`[${attribute}="${CSS.escape(key)}"]`);
    if (focus && row) {
      openSectionsAround(row);
      row.focus();
    }
    row?.scrollIntoView({ block: 'nearest' });
  });
  return () => cancelAnimationFrame(frame);
}

export function ExplorerTree({
  ref,
  label,
  openItems,
  onOpenItemChange,
  dropTarget,
  noMatches,
  onDeselect,
  rootMenu,
  empty,
  indent = 0,
  onKeyDown,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  label: string;
  openItems: readonly string[];
  onOpenItemChange: (value: string, open: boolean) => void;
  dropTarget: boolean;
  noMatches: boolean;
  onDeselect: () => void;
  rootMenu?: ReactNode;
  indent?: number;
  empty?: ReactNode;
  children: ReactNode;
}) {
  const classes = useExplorerTreeStyles();
  const [menuPosition, setMenuPosition] = useState<ContextMenuPosition | null>(null);
  const [stickyFolders, setStickyFolders] = useState<StickyFolder[]>([]);
  const treeContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = treeContainerRef.current;
    const scrollArea = container?.closest('[data-explorer-scroll]');
    if (!container || !scrollArea) return;

    const rows = [...container.querySelectorAll<HTMLElement>('[data-explorer-row]')];
    const items = new Map<string | null, (StickyTreeItem & { element: HTMLElement })[]>();
    for (const row of rows) {
      const value = row.dataset.explorerValue;
      if (!value) continue;
      const parentValue = row.dataset.explorerParent ?? null;
      const siblings = items.get(parentValue) ?? [];
      siblings.push({
        value,
        parentValue,
        name: row.dataset.explorerName ?? '',
        level: Number(row.dataset.explorerLevel),
        isFolder: row.dataset.explorerFolder === 'true',
        open: row.dataset.explorerOpen === 'true',
        element: row,
      });
      items.set(parentValue, siblings);
    }

    const update = () => {
      const viewportTop = scrollArea.getBoundingClientRect().top + scrollArea.clientTop;
      const scrolledPast = container.getBoundingClientRect().bottom <= viewportTop;
      const next = scrolledPast
        ? []
        : getStickyFolders(items, (item) => item.element.getBoundingClientRect().top, viewportTop);
      setStickyFolders((current) =>
        current.length === next.length &&
        current.every(
          (folder, index) =>
            folder.name === next[index]?.name && folder.level === next[index]?.level,
        )
          ? current
          : next,
      );
    };

    update();
    scrollArea.addEventListener('scroll', update, { passive: true });
    return () => scrollArea.removeEventListener('scroll', update);
  }, [children, noMatches, openItems]);

  if (noMatches) return null;
  return (
    <>
      <div
        ref={treeContainerRef}
        className={classes.treeContainer}
        tabIndex={onKeyDown ? -1 : undefined}
        onKeyDown={onKeyDown}
      >
        <div
          className={classes.sticky}
          aria-hidden="true"
        >
          <div className={classes.stickyRows}>
            {stickyFolders.map((folder) => (
              <div
                key={`${folder.level}:${folder.name}`}
                className={classes.stickyRow}
                style={{ paddingLeft: (folder.level + indent) * TREE_INDENT }}
              >
                <span className={classes.stickyTwistie}>
                  <ChevronRightRegular />
                </span>
                <FolderOpenRegular className={classes.stickyIcon} />
                <span className={classes.stickyName}>{folder.name}</span>
              </div>
            ))}
          </div>
        </div>
        {empty}
        <FlatTree
          ref={ref}
          className={mergeClasses(classes.tree, dropTarget && classes.dropTarget)}
          aria-label={label}
          data-explorer-root-drop={dropTarget ? '' : undefined}
          aria-multiselectable
          openItems={openItems}
          onOpenChange={(_, data) => onOpenItemChange(String(data.value), data.open)}
          onClick={(event) => {
            if (event.target === event.currentTarget) onDeselect();
          }}
          onContextMenu={(event) => {
            if (event.target !== event.currentTarget) return;
            event.preventDefault();
            event.stopPropagation();
            onDeselect();
            if (rootMenu) setMenuPosition({ x: event.clientX, y: event.clientY });
          }}
        >
          {children}
        </FlatTree>
      </div>
      {rootMenu && (
        <ContextMenu
          position={menuPosition}
          onClose={() => setMenuPosition(null)}
        >
          {rootMenu}
        </ContextMenu>
      )}
    </>
  );
}

const isOnRow = (target: EventTarget) =>
  target instanceof Element && !!target.closest('[data-explorer-row]');

/** Rows open their own context menus. */
export function ExplorerSection({
  title,
  open,
  onOpenChange,
  placement = 'bottom',
  menu,
  actions,
  count,
  summary,
  dropZone,
  flush = false,
  first = false,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placement?: 'top' | 'bottom';
  menu?: ReactNode;
  actions?: ReactNode;
  count?: ReactNode;
  summary?: string;
  dropZone?: HTMLAttributes<HTMLDivElement>;
  flush?: boolean;
  first?: boolean;
  children: ReactNode;
}) {
  const classes = useStyles();
  const headerId = useId();
  const bodyId = useId();
  const [menuPosition, setMenuPosition] = useState<ContextMenuPosition | null>(null);
  return (
    <section
      className={mergeClasses(
        classes.section,
        placement === 'top' && classes.topSection,
        first && classes.sectionFirst,
        dropZone?.onDrop && classes.sectionDroppable,
      )}
      aria-labelledby={headerId}
      data-collapsed={open ? undefined : ''}
      onContextMenu={(event) => {
        if (!menu || isOnRow(event.target)) return;
        event.preventDefault();
        setMenuPosition({ x: event.clientX, y: event.clientY });
      }}
    >
      {menu && (
        <ContextMenu
          position={menuPosition}
          onClose={() => setMenuPosition(null)}
        >
          {menu}
        </ContextMenu>
      )}
      <div
        {...dropZone}
        className={classes.sectionHeaderRow}
        data-explorer-section-header=""
      >
        <button
          id={headerId}
          type="button"
          className={classes.sectionHeader}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => onOpenChange(!open)}
        >
          <span className={mergeClasses(classes.chevron, open && classes.chevronOpen)}>
            <ChevronRightRegular />
          </span>
          <span
            className={classes.sectionTitle}
            title={title}
          >
            {title}
          </span>
        </button>
        {count !== undefined && <span className={classes.sectionCount}>{count}</span>}
        {actions && (
          <div
            className={classes.actions}
            data-explorer-actions
          >
            {actions}
          </div>
        )}
      </div>
      {!open && summary && (
        <span
          className={classes.sectionSummary}
          title={summary}
        >
          {summary}
        </span>
      )}
      <div
        id={bodyId}
        className={flush ? classes.sectionBodyFlush : classes.sectionBody}
        data-explorer-scroll={flush ? undefined : ''}
        hidden={!open}
      >
        {children}
      </div>
    </section>
  );
}

export function Panel({ children, ...props }: HTMLAttributes<HTMLDivElement>) {
  const classes = useStyles();
  return (
    // DrawerBody pads its first and last child; panels line up their own content.
    <DrawerBody
      {...props}
      className="overflow-hidden p-0!"
      onDragOver={(event) => {
        if (event.defaultPrevented || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'none';
      }}
    >
      <div className={classes.root}>{children}</div>
    </DrawerBody>
  );
}

export function PanelHeader({
  title,
  className,
  actions,
  children,
}: {
  title: string;
  className?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const classes = useStyles();
  return (
    <div className={mergeClasses(classes.header, className)}>
      <span
        className={classes.title}
        title={title}
      >
        {title}
      </span>
      {actions && (
        <div
          className={classes.actions}
          data-explorer-actions
        >
          {actions}
        </div>
      )}
      {children}
    </div>
  );
}

export function ExplorerSections({
  id,
  sections,
  fill = 0,
  fillOpen,
  overlay,
}: {
  id: string;
  sections: readonly { key: string; node: ReactNode }[];
  fill?: number;
  fillOpen: boolean;
  overlay?: ReactNode;
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  const savedHeights = useDrawerStore((state) => state.sectionHeights);
  const saveHeights = useDrawerStore((state) => state.setSectionHeights);
  const [dragHeights, setDragHeights] = useState<Record<string, number> | null>(null);
  const paneElements = useRef(new Map<string, HTMLDivElement>());
  const dragStart = useRef<Pane[]>([]);
  const heightKey = (pane: string) => `${id}/${pane}`;
  const heights = { ...savedHeights, ...dragHeights };

  const measure = (): Pane[] =>
    sections.map(({ key }) => {
      const element = paneElements.current.get(key);
      const top = element?.getBoundingClientRect().top ?? 0;
      const message = element?.querySelector('[data-explorer-message]');
      return {
        key: heightKey(key),
        height: element?.getBoundingClientRect().height ?? 0,
        min: Math.max(MIN_PANE_HEIGHT, (message?.getBoundingClientRect().bottom ?? top) - top),
        open: !!element && !element.querySelector(':scope > [data-collapsed]'),
      };
    });
  const paneStyle = (key: string, index: number): CSSProperties => {
    const height = heights[heightKey(key)];
    return {
      flexGrow: Math.max(1, 10 ** (8 - 4 * Math.abs(index - fill))),
      flexBasis: index === fill ? 0 : (height ?? 'auto'),
      maxHeight: index !== fill && fillOpen && height === undefined ? '40%' : undefined,
    };
  };

  return (
    <div className={classes.panes}>
      {sections.map((pane, index) => (
        <Fragment key={pane.key}>
          {index > 0 && (
            <Sash
              label={t('explorer.resizeSections')}
              onDragStart={() => {
                dragStart.current = measure();
              }}
              onDrag={(delta) => setDragHeights(resizePanes(dragStart.current, index, delta))}
              onDragEnd={() => {
                if (dragHeights) saveHeights(dragHeights);
                setDragHeights(null);
              }}
              onStep={(step) => saveHeights(resizePanes(measure(), index, step))}
            />
          )}
          <div
            ref={(element) => {
              if (element) paneElements.current.set(pane.key, element);
              else paneElements.current.delete(pane.key);
            }}
            className={mergeClasses(classes.pane, classes.fitMessage)}
            style={paneStyle(pane.key, index)}
          >
            {pane.node}
          </div>
        </Fragment>
      ))}
      {overlay}
    </div>
  );
}

export function Explorer({
  id,
  title,
  actions,
  search,
  onSearchChange,
  resultCount,
  topSection,
  footer,
  overlay,
  libraryMenu,
  children,
  ...scrollAreaProps
}: HTMLAttributes<HTMLDivElement> & {
  id: string;
  title: string;
  actions: ReactNode;
  search: string;
  onSearchChange: (search: string) => void;
  resultCount?: number;
  topSection?: ReactNode;
  footer?: ReactNode;
  overlay?: ReactNode;
  libraryMenu?: ReactNode;
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  const [scrolled, setScrolled] = useState(false);
  const libraryOpen = useDrawerStore((state) => !state.collapsedLibraries.includes(id));
  const setLibraryOpen = useDrawerStore((state) => state.setLibraryOpen);
  const searching = search.trim() !== '';
  const panes = [
    {
      key: 'main',
      node: (
        <ExplorerSection
          title={t('explorer.library')}
          open={libraryOpen || searching}
          onOpenChange={(open) => setLibraryOpen(id, open)}
          menu={libraryMenu}
          dropZone={scrollAreaProps}
          flush
          first
        >
          <div
            {...scrollAreaProps}
            className={classes.scrollArea}
            data-explorer-scroll=""
            onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}
          >
            {children}
          </div>
        </ExplorerSection>
      ),
    },
    ...Children.toArray(footer)
      .filter(isValidElement)
      .map((node) => ({ key: String(node.key), node })),
  ];
  return (
    <Panel>
      <PanelHeader
        title={title}
        className={scrolled ? classes.headerScrolled : undefined}
        actions={actions}
      />
      {topSection}
      <div className={classes.search}>
        <SearchBox
          className={classes.searchInput}
          size="small"
          value={search}
          placeholder={t('explorer.search')}
          aria-label={t('explorer.search')}
          contentAfter={
            searching && resultCount !== undefined ? (
              <span
                className={classes.searchCount}
                role="status"
              >
                {t('explorer.results', { count: resultCount })}
              </span>
            ) : undefined
          }
          onChange={(_, data) => onSearchChange(data.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && search) {
              event.stopPropagation();
              onSearchChange('');
            }
          }}
        />
      </div>
      <ExplorerSections
        id={id}
        sections={panes}
        fillOpen={libraryOpen}
        overlay={overlay}
      />
    </Panel>
  );
}

export type ExplorerCard = {
  key: string;
  icon: ReactElement;
  label: string;
  description: string;
  onClick?: () => void;
  menu?: ReactNode;
};

function ActionCard({ card }: { card: ExplorerCard }) {
  const classes = useStyles();
  const button = (
    <button
      type="button"
      className={classes.card}
      aria-haspopup={card.menu ? 'menu' : undefined}
      onClick={card.onClick}
    >
      <span
        className={classes.cardIcon}
        aria-hidden
      >
        {card.icon}
      </span>
      <span className={classes.cardText}>
        <span className={classes.cardLabel}>{card.label}</span>
        <span className={classes.cardDescription}>{card.description}</span>
      </span>
      {card.menu && (
        <ChevronRightRegular
          className={classes.cardChevron}
          aria-hidden
        />
      )}
    </button>
  );
  if (!card.menu) return button;
  return (
    <Menu positioning="after-top">
      <MenuTrigger disableButtonEnhancement>{button}</MenuTrigger>
      <MenuPopover>
        <MenuList>{card.menu}</MenuList>
      </MenuPopover>
    </Menu>
  );
}

export type ExplorerDrop = { title: string; description: string; onChoose: () => void };

export function ExplorerEmpty({
  icon,
  title,
  body,
  cards = [],
  links = [],
  drop,
}: {
  icon: ReactElement;
  title: string;
  body?: string;
  cards?: readonly ExplorerCard[];
  links?: readonly { label: string; onClick: () => void }[];
  drop?: ExplorerDrop;
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  return (
    <div
      className={classes.empty}
      data-explorer-empty=""
    >
      <span
        className={classes.emptyIcon}
        aria-hidden
      >
        {icon}
      </span>
      <p
        className={classes.emptyTitle}
        role="status"
      >
        {title}
      </p>
      {body && <p className={classes.emptyBody}>{body}</p>}
      {cards.length > 0 && (
        <div className={classes.cards}>
          {cards.map((card) => (
            <ActionCard
              key={card.key}
              card={card}
            />
          ))}
        </div>
      )}
      {links.length > 0 && (
        <div className={classes.links}>
          {links.map((link) => (
            <Button
              key={link.label}
              className={classes.link}
              appearance="transparent"
              size="small"
              onClick={link.onClick}
            >
              {link.label}
            </Button>
          ))}
        </div>
      )}
      {drop && (
        <button
          type="button"
          className={classes.dropZone}
          onClick={drop.onChoose}
        >
          <ArrowUploadRegular
            className={classes.dropZoneIcon}
            aria-hidden
          />
          <span className={classes.dropZoneTitle}>{drop.title}</span>
          <span>{drop.description}</span>
          <span className={classes.dropZoneChoose}>{t('explorer.dropZone.choose')}</span>
        </button>
      )}
    </div>
  );
}

export function ExplorerError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const classes = useStyles();
  const { t } = useTranslation();
  return (
    <div
      className={classes.error}
      role="alert"
    >
      <ErrorCircleRegular
        className={classes.errorIcon}
        aria-hidden
      />
      <span className={classes.errorText}>{message}</span>
      <Button
        appearance="transparent"
        size="small"
        onClick={onRetry}
      >
        {t('common.retry')}
      </Button>
    </div>
  );
}
