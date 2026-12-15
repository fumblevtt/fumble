import { useRoomId } from '@client/components/Room/RoomContext';
import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { CopyLinkMenuItem } from '@client/components/Explorer/CopyLinkMenuItem';
import { OpenInNewWindowMenuItem } from '@client/components/Explorer/OpenInNewWindowMenuItem';
import { useAudioEngineState } from '@client/features/audio/hooks/useRoomAudio';
import { isPlaying } from '@client/features/audio/utils/playback';
import { useExportCharacter } from '@client/features/characters/api/characters';
import {
  SceneActionMenuItems,
  useSummonDialog,
} from '@client/features/scenes/components/SceneActionMenuItems';
import { isStandaloneWindow, type Tab, tabKey, type TabRef } from '@client/stores/tabs';
import {
  Button,
  makeStyles,
  Menu,
  MenuDivider,
  MenuGroup,
  MenuGroupHeader,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  mergeClasses,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { transition } from '@client/lib/motion';
import {
  ArrowDownloadRegular,
  ChevronDownRegular,
  CodeRegular,
  DismissRegular,
  DocumentPersonRegular,
  DocumentTextRegular,
  ImageRegular,
  LockClosedRegular,
  PinRegular,
  Speaker2Regular,
  TextBulletListTreeRegular,
} from '@fluentui/react-icons';
import { isNoteImage, isNoteMarkdown } from '@fumblevtt/shared';
import { type KeyboardEvent, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type OpenItems, useOpenItems } from '../hooks/useOpenItems';
import { useRevealTab } from '../hooks/useRevealTab';

const DRAG_DATA_TYPE = 'application/x-fumblevtt-tab';
const FADE_PX = 24;
const FADE = `${FADE_PX}px`;

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flex: 1,
    alignItems: 'center',
    gap: tokens.spacingHorizontalXXS,
    minWidth: 0,
  },
  tablist: {
    position: 'relative',
    display: 'flex',
    flex: '0 1 auto',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXXS,
    minWidth: 0,
    height: '32px',
    overflowX: 'auto',
    overflowY: 'hidden',
    // A thin bar that shows on hover, like VS Code's tabs; flipped, so it runs along the top.
    transform: 'scaleY(-1)',
    '& > *': { transform: 'scaleY(-1)' },
    '::-webkit-scrollbar': { height: '3px' },
    '::-webkit-scrollbar-thumb': { backgroundColor: 'transparent' },
    ':hover::-webkit-scrollbar-thumb': { backgroundColor: tokens.colorNeutralStroke1 },
    '::-webkit-scrollbar-thumb:hover': { backgroundColor: tokens.colorNeutralStroke1Hover },
    // Firefox has no scrollbar pseudo-elements, only the standard properties.
    '@supports not selector(::-webkit-scrollbar)': { scrollbarWidth: 'thin' },
  },
  fadeStart: { maskImage: `linear-gradient(to right, transparent, black ${FADE})` },
  fadeEnd: { maskImage: `linear-gradient(to left, transparent, black ${FADE})` },
  fadeBoth: {
    maskImage: `linear-gradient(to right, transparent, black ${FADE}, black calc(100% - ${FADE}), transparent)`,
  },
  tab: {
    position: 'relative',
    display: 'flex',
    flex: '0 1 auto',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    // Room for a short name next to the icon and close button.
    minWidth: '120px',
    maxWidth: '200px',
    height: '28px',
    boxSizing: 'border-box',
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalXXS,
    borderRadius: tokens.borderRadiusMedium,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
    cursor: 'pointer',
    userSelect: 'none',
    ':hover': {
      color: tokens.colorNeutralForeground1,
      backgroundColor: tokens.colorSubtleBackgroundHover,
    },
    ':hover > button': { opacity: 1 },
    ':focus-visible > button': { opacity: 1 },
    ':focus-visible': {
      outlineWidth: tokens.strokeWidthThick,
      outlineStyle: 'solid',
      outlineColor: tokens.colorStrokeFocus2,
      outlineOffset: `calc(${tokens.strokeWidthThick} * -1)`,
    },
  },
  active: {
    color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
    ':hover': { backgroundColor: tokens.colorNeutralBackground1 },
    '::after': {
      content: '""',
      position: 'absolute',
      left: tokens.spacingHorizontalS,
      right: tokens.spacingHorizontalS,
      bottom: 0,
      height: tokens.strokeWidthThicker,
      borderRadius: tokens.borderRadiusCircular,
      backgroundColor: tokens.colorCompoundBrandStroke,
    },
  },
  dropBefore: { boxShadow: `inset ${tokens.strokeWidthThick} 0 0 ${tokens.colorBrandStroke1}` },
  dropAfter: {
    boxShadow: `inset calc(${tokens.strokeWidthThick} * -1) 0 0 ${tokens.colorBrandStroke1}`,
  },
  icon: {
    order: -2,
    display: 'flex',
    flexShrink: 0,
    fontSize: '16px',
  },
  name: {
    flex: '1 1 auto',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  preview: { fontStyle: 'italic' },
  playersScene: { fontWeight: tokens.fontWeightSemibold },
  indicator: {
    display: 'flex',
    flexShrink: 0,
    fontSize: '16px',
    color: tokens.colorNeutralForeground3,
  },
  // After the name in the markup, so the tab's accessible name starts with the name; shown between icon and name.
  lock: {
    order: -1,
    display: 'flex',
    flexShrink: 0,
    fontSize: '12px',
    color: tokens.colorNeutralForeground3,
  },
  slot: {
    display: 'flex',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    width: '24px',
    height: '24px',
    fontSize: '16px',
    color: tokens.colorNeutralForeground3,
  },
  lockedTab: { paddingRight: tokens.spacingHorizontalS },
  // Keeps Fluent Button's own color transitions, which a bare `transitionProperty` would replace.
  close: { opacity: 0, ...transition('opacity, background, border, color') },
  closeVisible: { opacity: 1 },
  overflow: { flexShrink: 0 },
  popover: { minWidth: '240px', maxWidth: 'min(360px, 90vw)' },
  item: { minWidth: 0 },
  itemContent: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  current: { backgroundColor: tokens.colorSubtleBackgroundSelected },
});

// The icons of their rows in the sidebar.
function ItemIcon({ items, tab }: { items: OpenItems; tab: TabRef }) {
  if (tab.kind === 'character') return <DocumentPersonRegular />;
  if (tab.kind === 'scene') return <ImageRegular />;
  const path = items.notePathOf(tab) ?? '.md';
  if (isNoteImage(path)) return <ImageRegular />;
  return isNoteMarkdown(path) ? <DocumentTextRegular /> : <CodeRegular />;
}

function SceneAudioIndicator({ sceneId }: { sceneId: string }) {
  const classes = useStyles();
  const { t } = useTranslation();
  const { tracks } = useAudioEngineState();
  const playing = Object.values(tracks).some(
    (status) => status.sceneId === sceneId && isPlaying(status),
  );
  if (!playing) return null;
  return (
    <span
      className={classes.indicator}
      role="img"
      aria-label={t('tabs.playingAudio')}
      title={t('tabs.playingAudio')}
    >
      <Speaker2Regular />
    </span>
  );
}

function TabActions({ items, tab }: { items: OpenItems; tab: Tab }) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const summon = useSummonDialog();
  const exportCharacter = useExportCharacter(roomId);
  const revealTab = useRevealTab();
  const { tabs } = items;
  const index = tabs.indexOf(tab);
  return (
    <>
      {tab.preview && <MenuItem onClick={() => items.keep(tab)}>{t('tabs.menu.keep')}</MenuItem>}
      <MenuItem
        disabled={items.isLocked(tab)}
        onClick={() => items.close(tab)}
      >
        {t('tabs.menu.close')}
      </MenuItem>
      <MenuItem
        disabled={!tabs.some((other) => other !== tab && !items.isPinned(other))}
        onClick={() => items.closeUnpinned((other) => other !== tab)}
      >
        {t('tabs.menu.closeOthers')}
      </MenuItem>
      <MenuItem
        disabled={!tabs.slice(index + 1).some((other) => !items.isPinned(other))}
        onClick={() => items.closeUnpinned((_, other) => other > index)}
      >
        {t('tabs.menu.closeRight')}
      </MenuItem>
      {!items.keepsLastTab && (
        <MenuItem onClick={() => items.closeUnpinned(() => true)}>
          {t('tabs.menu.closeAll')}
        </MenuItem>
      )}
      {tab.kind === 'scene' && items.choosesScenes && (
        <>
          <MenuDivider />
          <SceneActionMenuItems
            sceneId={tab.id}
            onSummon={() => summon(tab.id, items.nameOf(tab))}
          />
        </>
      )}
      {tab.kind === 'character' && (
        <>
          <MenuDivider />
          <MenuItem
            icon={<ArrowDownloadRegular />}
            onClick={() => exportCharacter.mutate(tab.id)}
          >
            {t('characters.export')}
          </MenuItem>
        </>
      )}
      {(tab.kind !== 'scene' || items.canNavigate) && (
        <>
          <MenuDivider />
          <OpenInNewWindowMenuItem
            kind={tab.kind}
            id={tab.id}
          />
          <CopyLinkMenuItem
            kind={tab.kind}
            id={tab.id}
          />
          {!isStandaloneWindow() && (
            <MenuItem
              icon={<TextBulletListTreeRegular />}
              onClick={() => revealTab(tab)}
            >
              {t('tabs.menu.reveal')}
            </MenuItem>
          )}
        </>
      )}
      {!items.isLocked(tab) && (
        <>
          <MenuDivider />
          <MenuItem onClick={() => items.togglePin(tab)}>
            {t(tab.pinned ? 'tabs.menu.unpin' : 'tabs.menu.pin')}
          </MenuItem>
        </>
      )}
    </>
  );
}

/** Lists every open item, as the tabs scrolled out of sight are not, and the ones closed lately. */
function OverflowMenu({ items }: { items: OpenItems }) {
  const classes = useStyles();
  const { t } = useTranslation();
  return (
    <Menu positioning={{ position: 'below', align: 'end', autoSize: 'height' }}>
      <MenuTrigger>
        <Tooltip
          content={t('tabs.all')}
          relationship="label"
        >
          <Button
            className={classes.overflow}
            appearance="subtle"
            size="small"
            icon={<ChevronDownRegular />}
          />
        </Tooltip>
      </MenuTrigger>
      <MenuPopover className={classes.popover}>
        <MenuList hasIcons>
          <MenuGroup>
            <MenuGroupHeader>{t('tabs.open')}</MenuGroupHeader>
            {items.tabs.map((tab) => (
              <MenuItem
                key={tabKey(tab)}
                className={mergeClasses(classes.item, tab === items.active && classes.current)}
                content={{ className: classes.itemContent }}
                icon={
                  <ItemIcon
                    items={items}
                    tab={tab}
                  />
                }
                title={items.pathOf(tab)}
                aria-current={tab === items.active || undefined}
                onClick={() => items.show(tab)}
              >
                {items.nameOf(tab)}
              </MenuItem>
            ))}
          </MenuGroup>
          {items.recent.length > 0 && (
            <>
              <MenuDivider />
              <MenuGroup>
                <MenuGroupHeader>{t('tabs.recent')}</MenuGroupHeader>
                {items.recent.map((tab) => (
                  <MenuItem
                    key={tabKey(tab)}
                    className={classes.item}
                    content={{ className: classes.itemContent }}
                    icon={
                      <ItemIcon
                        items={items}
                        tab={tab}
                      />
                    }
                    title={items.pathOf(tab)}
                    onClick={() => items.reopen(tab)}
                  >
                    {items.nameOf(tab)}
                  </MenuItem>
                ))}
              </MenuGroup>
            </>
          )}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

const isTab = (element: Element): element is HTMLElement =>
  element instanceof HTMLElement && element.getAttribute('role') === 'tab';

function focusSibling(event: KeyboardEvent<HTMLElement>) {
  const tabs = [...(event.currentTarget.parentElement?.children ?? [])].filter(isTab);
  const index = tabs.indexOf(event.currentTarget);
  const target =
    event.key === 'ArrowLeft'
      ? tabs[index - 1]
      : event.key === 'ArrowRight'
        ? tabs[index + 1]
        : event.key === 'Home'
          ? tabs[0]
          : event.key === 'End'
            ? tabs.at(-1)
            : undefined;
  if (!target) return false;
  target.focus();
  return true;
}

/** The open scenes, notes and sheets as tabs; those that do not fit scroll, and a menu lists them all. */
export function ContentTabs() {
  const classes = useStyles();
  const { t } = useTranslation();
  const items = useOpenItems();
  const { tabs, active } = items;
  const focusable = active ?? tabs[0];

  const listRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const activeKey = active && tabKey(active);
  const revealActive = useEffectEvent(() => {
    const list = listRef.current;
    if (!activeKey || !list) return;
    const tab = list.querySelector<HTMLElement>(`[data-tab="${CSS.escape(activeKey)}"]`);
    if (!tab) return;
    // Scrolls only the list: scrollIntoView would also move the card it sits in.
    if (tab.offsetLeft - FADE_PX < list.scrollLeft) list.scrollLeft = tab.offsetLeft - FADE_PX;
    else if (tab.offsetLeft + tab.offsetWidth + FADE_PX > list.scrollLeft + list.clientWidth)
      list.scrollLeft = tab.offsetLeft + tab.offsetWidth + FADE_PX - list.clientWidth;
  });
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const start = list.scrollLeft > 0;
      const end = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      setEdges((previous) =>
        previous.start === start && previous.end === end ? previous : { start, end },
      );
    };
    // A new tab reaches its width only after it is added, so the active one is revealed again then.
    const observer = new ResizeObserver(() => {
      revealActive();
      measure();
    });
    observer.observe(list);
    for (const child of list.children) observer.observe(child);
    list.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      list.removeEventListener('scroll', measure);
    };
  }, [tabs]);
  useEffect(() => revealActive(), [activeKey]);

  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const dragged = useRef<Tab | null>(null);
  const [menu, setMenu] = useState<(ContextMenuPosition & { tab: Tab }) | null>(null);
  const menuTab = menu && tabs.find((tab) => tabKey(tab) === tabKey(menu.tab));

  const lockedCount = tabs.filter(items.isLocked).length;
  const pinnedCount = tabs.filter(items.isPinned).length;

  return (
    <div className={classes.root}>
      <div
        ref={listRef}
        className={mergeClasses(
          classes.tablist,
          edges.start && edges.end
            ? classes.fadeBoth
            : edges.start
              ? classes.fadeStart
              : edges.end && classes.fadeEnd,
        )}
        role="tablist"
        aria-label={t('tabs.label')}
        onWheel={(event) => {
          if (event.deltaY !== 0 && event.deltaX === 0)
            event.currentTarget.scrollLeft += event.deltaY;
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes(DRAG_DATA_TYPE)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          // Firefox can target the text node instead of its element.
          const element =
            event.target instanceof Element
              ? event.target
              : event.target instanceof Node
                ? event.target.parentElement
                : null;
          const target = element?.closest<HTMLElement>('[data-tab-index]');
          const index = target ? Number(target.dataset.tabIndex) : tabs.length;
          const [min, max] = dragged.current?.pinned
            ? [lockedCount, pinnedCount]
            : [pinnedCount, tabs.length];
          setDropIndex(Math.min(Math.max(index, min), max));
        }}
        onDragLeave={(event) => {
          const into = event.relatedTarget;
          if (!(into instanceof Node && event.currentTarget.contains(into))) setDropIndex(null);
        }}
        onDrop={(event) => {
          event.preventDefault();
          const key = event.dataTransfer.getData(DRAG_DATA_TYPE);
          const from = tabs.findIndex((tab) => tabKey(tab) === key);
          if (from >= 0 && dropIndex !== null)
            items.move(tabs[from], dropIndex > from ? dropIndex - 1 : dropIndex);
          setDropIndex(null);
        }}
      >
        {tabs.map((tab, index) => {
          const key = tabKey(tab);
          const isActive = tab === active;
          const name = items.nameOf(tab);
          const locked = items.isLocked(tab);
          return (
            <Tooltip
              // Who cannot choose scenes has one scene tab, which the server moves: kept, so it does not flicker.
              key={tab.kind === 'scene' && !items.canNavigate ? 'scene' : key}
              content={items.pathOf(tab)}
              relationship="description"
              positioning="below"
            >
              <div
                data-tab={key}
                data-tab-index={index}
                role="tab"
                aria-selected={isActive}
                tabIndex={tab === focusable ? 0 : -1}
                draggable={!locked}
                className={mergeClasses(
                  classes.tab,
                  isActive && classes.active,
                  locked && classes.lockedTab,
                  dropIndex === index && classes.dropBefore,
                  dropIndex === tabs.length && index === tabs.length - 1 && classes.dropAfter,
                )}
                onClick={() => items.show(tab)}
                // Keeps a preview, as a double click on its row in the sidebar does.
                onDoubleClick={() => items.keep(tab)}
                onMouseDown={(event) => {
                  if (event.button === 1) event.preventDefault();
                }}
                onAuxClick={(event) => {
                  if (event.button === 1 && !items.isPinned(tab)) items.close(tab);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') items.show(tab);
                  else if (event.key === 'Delete') {
                    if (!items.isPinned(tab)) items.close(tab);
                  } else if (!focusSibling(event)) return;
                  event.preventDefault();
                }}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData(DRAG_DATA_TYPE, key);
                  dragged.current = tab;
                }}
                onDragEnd={() => {
                  dragged.current = null;
                  setDropIndex(null);
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  const { left, bottom } = event.currentTarget.getBoundingClientRect();
                  // Opened by keyboard (Shift+F10, the menu key), the event has no pointer position.
                  const fromKeyboard = event.clientX === 0 && event.clientY === 0;
                  setMenu({
                    x: fromKeyboard ? left : event.clientX,
                    y: fromKeyboard ? bottom : event.clientY,
                    tab,
                  });
                }}
              >
                <span className={classes.icon}>
                  <ItemIcon
                    items={items}
                    tab={tab}
                  />
                </span>
                <span
                  className={mergeClasses(
                    classes.name,
                    tab.preview && classes.preview,
                    items.isPlayersScene(tab) && classes.playersScene,
                  )}
                >
                  {name}
                </span>
                {tab.kind === 'scene' && <SceneAudioIndicator sceneId={tab.id} />}
                {locked ? (
                  <span
                    className={classes.lock}
                    role="img"
                    aria-label={t('tabs.locked')}
                  >
                    <LockClosedRegular />
                  </span>
                ) : tab.pinned ? (
                  <span
                    className={classes.slot}
                    role="img"
                    aria-label={t('tabs.pinned')}
                  >
                    <PinRegular />
                  </span>
                ) : (
                  <Button
                    className={mergeClasses(
                      classes.slot,
                      classes.close,
                      isActive && classes.closeVisible,
                    )}
                    appearance="subtle"
                    size="small"
                    icon={<DismissRegular />}
                    aria-label={t('tabs.close', { name })}
                    tabIndex={-1}
                    onClick={(event) => {
                      event.stopPropagation();
                      items.close(tab);
                    }}
                  />
                )}
              </div>
            </Tooltip>
          );
        })}
      </div>
      <OverflowMenu items={items} />
      <ContextMenu
        position={menu}
        onClose={() => setMenu(null)}
      >
        {menuTab && (
          <TabActions
            items={items}
            tab={menuTab}
          />
        )}
      </ContextMenu>
    </div>
  );
}
