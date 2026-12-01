import {
  DrawerBody,
  FlatTree,
  SearchBox,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { ChevronRightRegular, FolderOpenRegular } from '@fluentui/react-icons';
import { useDrawerStore } from '@client/stores/drawer';
import {
  Children,
  type CSSProperties,
  Fragment,
  type HTMLAttributes,
  type KeyboardEvent,
  isValidElement,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Sash } from '@client/components/Sash';
import { ContextMenu, type ContextMenuPosition } from './ContextMenu';
import {
  getStickyFolders,
  STICKY_ROW_HEIGHT,
  type StickyFolder,
  type StickyTreeItem,
} from './tree';
import { DROP_TARGET_BACKGROUND, TREE_INDENT, treeVars } from './TreeRow';

const ACTIONS_DISPLAY = '--explorer-actions';
const PANE_WEIGHT = '--explorer-pane-weight';
const MIN_PANE_HEIGHT = 66;

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    [ACTIONS_DISPLAY]: 'none',
    ':hover': { [ACTIONS_DISPLAY]: 'flex' },
    ':focus-within': { [ACTIONS_DISPLAY]: 'flex' },
    ':has([data-explorer-actions] [aria-expanded="true"])': { [ACTIONS_DISPLAY]: 'flex' },
  },
  header: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexShrink: 0,
    alignItems: 'center',
    height: '35px',
    paddingLeft: '20px',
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
    paddingRight: tokens.spacingHorizontalS,
    paddingBottom: tokens.spacingVerticalXS,
    paddingLeft: '20px',
  },
  searchInput: { width: '100%', maxWidth: 'none' },
  message: {
    flexShrink: 0,
    paddingTop: tokens.spacingVerticalS,
    paddingRight: tokens.spacingHorizontalL,
    paddingLeft: '20px',
    color: tokens.colorNeutralForeground3,
  },
  scrollArea: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
    overflowX: 'hidden',
    overflowY: 'auto',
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
  },
  sectionHeaderRow: {
    display: 'flex',
    alignItems: 'center',
    flexShrink: 0,
    height: '22px',
    paddingRight: tokens.spacingHorizontalS,
  },
  panes: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
    // Hidden also takes the sash out of the tab order and pointer hits.
    '& > :has([data-collapsed]) + [role="separator"], & > [role="separator"]:has(+ * [data-collapsed])':
      { visibility: 'hidden' },
  },
  pane: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: `var(${PANE_WEIGHT}, 1)`,
    flexShrink: 1,
    flexBasis: 0,
    minHeight: `${MIN_PANE_HEIGHT}px`,
    ':has([data-collapsed])': { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', minHeight: 0 },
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
    fontSize: '16px',
    transitionProperty: 'transform',
    transitionDuration: tokens.durationFaster,
  },
  chevronOpen: { transform: 'rotate(90deg)' },
  sectionBody: { flexGrow: 1, minHeight: 0, overflowX: 'hidden', overflowY: 'auto' },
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
  dropTarget: { backgroundImage: DROP_TARGET_BACKGROUND },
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
  return <p className={classes.message}>{children}</p>;
}

export function revealTreeRow(
  tree: HTMLElement | null,
  attribute: string,
  key: string,
  focus = true,
) {
  const frame = requestAnimationFrame(() => {
    const row = tree?.querySelector<HTMLElement>(`[${attribute}="${CSS.escape(key)}"]`);
    if (focus) row?.focus();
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
  empty?: ReactNode;
  children: ReactNode;
}) {
  const classes = useExplorerTreeStyles();
  const { t } = useTranslation();
  const [menuPosition, setMenuPosition] = useState<ContextMenuPosition | null>(null);
  const [stickyFolders, setStickyFolders] = useState<StickyFolder[]>([]);
  const treeContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = treeContainerRef.current;
    const scrollArea = container?.parentElement;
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
      const next = getStickyFolders(
        items,
        (item) => item.element.getBoundingClientRect().top,
        viewportTop,
      );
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

  if (noMatches) return <ExplorerMessage>{t('explorer.noMatches')}</ExplorerMessage>;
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
                style={{ paddingLeft: folder.level * TREE_INDENT }}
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
          aria-multiselectable
          openItems={openItems}
          onOpenChange={(_, data) => onOpenItemChange(String(data.value), data.open)}
          onClick={(event) => {
            if (event.target === event.currentTarget) onDeselect();
          }}
          onContextMenu={(event) => {
            if (event.target !== event.currentTarget) return;
            event.preventDefault();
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
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placement?: 'top' | 'bottom';
  menu?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const classes = useStyles();
  const headerId = useId();
  const bodyId = useId();
  const [menuPosition, setMenuPosition] = useState<ContextMenuPosition | null>(null);
  return (
    <section
      className={mergeClasses(classes.section, placement === 'top' && classes.topSection)}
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
      <div className={classes.sectionHeaderRow}>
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
          {title}
        </button>
        {actions && (
          <div
            className={classes.actions}
            data-explorer-actions
          >
            {actions}
          </div>
        )}
      </div>
      <div
        id={bodyId}
        className={classes.sectionBody}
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

export function Explorer({
  title,
  actions,
  search,
  onSearchChange,
  topSection,
  footer,
  children,
  ...scrollAreaProps
}: HTMLAttributes<HTMLDivElement> & {
  title: string;
  actions: ReactNode;
  search: string;
  onSearchChange: (search: string) => void;
  topSection?: ReactNode;
  footer?: ReactNode;
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  const [scrolled, setScrolled] = useState(false);
  const panes = [
    {
      key: 'main',
      node: (
        <div
          {...scrollAreaProps}
          className={classes.scrollArea}
          onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}
        >
          {children}
        </div>
      ),
    },
    ...Children.toArray(footer)
      .filter(isValidElement)
      .map((node) => ({ key: String(node.key), node })),
  ];
  // Remembered across reloads; while dragging, only this component updates, saved on release.
  const savedWeights = useDrawerStore((state) => state.sectionWeights);
  const saveWeights = useDrawerStore((state) => state.setSectionWeights);
  const [dragWeights, setDragWeights] = useState<Record<string, number> | null>(null);
  const weights = dragWeights ?? savedWeights;
  const paneElements = useRef(new Map<string, HTMLDivElement>());
  const dragHeights = useRef(new Map<string, number>());
  const known = Object.values(weights);
  const defaultWeight = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;

  const measure = () =>
    new Map([...paneElements.current].map(([key, el]) => [key, el.getBoundingClientRect().height]));
  const resize = (index: number, delta: number, heights: Map<string, number>) => {
    const above = panes[index - 1]?.key;
    const below = panes[index]?.key;
    if (!above || !below) return null;
    const collapsed = (key: string) =>
      !!paneElements.current.get(key)?.querySelector('[data-collapsed]');
    if (collapsed(above) || collapsed(below)) return null;
    const aboveHeight = heights.get(above) ?? 0;
    const belowHeight = heights.get(below) ?? 0;
    const clamped = Math.min(
      Math.max(delta, MIN_PANE_HEIGHT - aboveHeight),
      belowHeight - MIN_PANE_HEIGHT,
    );
    return {
      ...Object.fromEntries(heights),
      [above]: aboveHeight + clamped,
      [below]: belowHeight - clamped,
    };
  };
  const endDrag = () => {
    if (!dragWeights) return;
    saveWeights(dragWeights);
    setDragWeights(null);
  };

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
          onChange={(_, data) => onSearchChange(data.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && search) {
              event.stopPropagation();
              onSearchChange('');
            }
          }}
        />
      </div>
      <div className={classes.panes}>
        {panes.map((pane, index) => {
          const style: CSSProperties & Record<typeof PANE_WEIGHT, number> = {
            [PANE_WEIGHT]: weights[pane.key] ?? defaultWeight,
          };
          return (
            <Fragment key={pane.key}>
              {index > 0 && (
                <Sash
                  label={t('explorer.resizeSections')}
                  onDragStart={() => {
                    dragHeights.current = measure();
                  }}
                  onDrag={(delta) => {
                    const next = resize(index, delta, dragHeights.current);
                    if (next) setDragWeights(next);
                  }}
                  onDragEnd={endDrag}
                  onStep={(step) => {
                    const next = resize(index, step, measure());
                    if (next) saveWeights(next);
                  }}
                />
              )}
              <div
                ref={(element) => {
                  if (element) paneElements.current.set(pane.key, element);
                  else paneElements.current.delete(pane.key);
                }}
                className={classes.pane}
                style={style}
              >
                {pane.node}
              </div>
            </Fragment>
          );
        })}
      </div>
    </Panel>
  );
}
