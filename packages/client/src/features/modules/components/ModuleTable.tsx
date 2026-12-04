import type { ModuleDownloads, ModuleSource } from '@client/api/modules';
import { moduleSource, ModuleSourceField } from '@client/components/ModuleSourceField';
import { showToast } from '@client/components/Toast/toast.service';
import {
  Button,
  Caption1,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Spinner,
  Switch,
  Text,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import {
  Add20Regular,
  AddRegular,
  ArrowSyncRegular,
  DeleteRegular,
  FolderArrowUpRegular,
} from '@fluentui/react-icons';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addModule,
  downloadIds,
  type ModuleRow,
  type ModuleSelection,
  moduleUpload,
  readUpload,
  sourceText,
  toggleModule,
} from '../moduleSelection';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
  },
  secondary: { color: tokens.colorNeutralForeground3 },
  list: { display: 'flex', flexDirection: 'column' },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalM} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
  },
  module: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    flex: 1,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  titleLine: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
  },
  version: {
    padding: `0 ${tokens.spacingHorizontalXS}`,
    borderRadius: tokens.borderRadiusSmall,
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground2,
    fontWeight: tokens.fontWeightSemibold,
  },
  source: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.colorNeutralForeground3,
    fontFamily: tokens.fontFamilyMonospace,
  },
  pending: { color: tokens.colorPaletteDarkOrangeForeground1 },
  add: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    width: '420px',
    maxWidth: 'calc(100vw - 48px)',
  },
  addButtons: { display: 'flex', gap: tokens.spacingHorizontalS, justifyContent: 'flex-end' },
  hidden: { display: 'none' },
});

declare module 'react' {
  interface InputHTMLAttributes<T> {
    /** Picks a folder instead of files (all browsers, despite the prefix). */
    webkitdirectory?: string;
  }
}

type ModuleListProps = {
  rows: ModuleRow[];
  selection: ModuleSelection;
  onChange: (selection: ModuleSelection) => void;
  downloads: ModuleDownloads;
  onRemove?: (row: ModuleRow) => void;
  disabled?: boolean;
  /**
   * Places the add button apart from the list, e.g. in a section's header actions, where it is the
   * primary action. Without it, the button sits above the list.
   */
  layout?: (parts: { add: ReactNode; list: ReactNode }) => ReactNode;
};

/** The modules as switches, and a popover to add one from a link or a folder. */
export function ModuleTable({
  rows,
  selection,
  onChange,
  downloads,
  onRemove,
  disabled,
  layout,
}: ModuleListProps) {
  const { t } = useTranslation();
  const classes = useStyles();
  const [source, setSource] = useState('');
  const [adding, setAdding] = useState(false);

  const folderInput = useRef<HTMLInputElement>(null);
  const download = useMutation({ mutationFn: downloads.download });
  const upload = useMutation({
    mutationFn: async (picked: File[]) => {
      // A picked folder is only checked here; it uploads when saved.
      const folder = moduleUpload(picked.map((file) => ({ path: file.webkitRelativePath, file })));
      if (!folder) throw new Error(t('modules.noModuleJson'));
      const read = await readUpload(folder);
      if ('error' in read) {
        throw new Error(
          read.error === 'missing'
            ? t('modules.missingFiles', { files: read.files.join(', ') })
            : t('modules.invalidManifest'),
        );
      }
      const name = folder.paths[0]?.split('/')[0] || read.module.id;
      return { ...read.module, source: {}, uploaded: name, upload: read.upload };
    },
    onSuccess: (module) => {
      onChange(addModule(selection, module));
      setAdding(false);
    },
  });
  const check = useMutation({
    mutationFn: async (row: ModuleRow) => (downloads.check ? downloads.check(row.key) : null),
    // A newer version is only downloaded here; saving installs it, cancelling discards it.
    onSuccess: (update, row) => {
      if (update) onChange(addModule(selection, { ...update, source: row.source }));
      else showToast({ intent: 'info', title: t('modules.upToDate', { title: row.title }) });
    },
    onError: (error) =>
      showToast({ intent: 'error', title: t('modules.checkFailed'), text: error.message }),
  });
  const busy = download.isPending || upload.isPending || check.isPending;
  const canCheck = (row: ModuleRow) =>
    !!downloads.check &&
    row.installed &&
    row.checked &&
    !row.uploaded &&
    !row.downloadId &&
    !row.upload;
  const error = download.error?.message ?? upload.error?.message;

  // Downloads not saved by the time the list closes are cancelled; saved ones are skipped.
  const discardDownloads = useEffectEvent(() => {
    const ids = downloadIds(selection);
    if (ids.length) void downloads.discard(ids);
  });
  useEffect(() => () => discardDownloads(), []);

  const add = (link: ModuleSource, onAdded?: () => void) => {
    if (busy) return;
    download.mutate(link, {
      onSuccess: (module) => {
        onChange(addModule(selection, { ...module, source: link }));
        download.reset();
        onAdded?.();
      },
    });
  };

  const addSource = () => {
    if (source.trim())
      add(moduleSource(source), () => {
        setSource('');
        setAdding(false);
      });
  };

  const toggle = (row: ModuleRow, checked: boolean) => {
    if (checked && !row.installed && !row.downloadId) add(row.source);
    else onChange(toggleModule(selection, row.key, checked));
  };

  const onCount = rows.filter((row) => row.checked).length;

  const count = (
    <Caption1 className={classes.secondary}>
      {rows.length > 0 && t('modules.count', { count: rows.length, on: onCount })}
    </Caption1>
  );

  const addButton = (
    <Popover
      open={adding}
      onOpenChange={(_, data) => setAdding(data.open)}
      positioning="below-end"
      trapFocus
    >
      <PopoverTrigger disableButtonEnhancement>
        <Button
          appearance={layout ? 'primary' : undefined}
          icon={<Add20Regular />}
          disabled={disabled}
        >
          {t('modules.addModule')}
        </Button>
      </PopoverTrigger>
      <PopoverSurface aria-label={t('modules.addModule')}>
        <div
          className={classes.add}
          // Enter in the field adds the link, and does not submit a form around the list.
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
            event.preventDefault();
            addSource();
          }}
        >
          <ModuleSourceField
            value={source}
            onChange={setSource}
            error={error}
          />
          <div className={classes.addButtons}>
            <Button
              icon={upload.isPending ? <Spinner size="tiny" /> : <FolderArrowUpRegular />}
              disabled={disabled || busy}
              onClick={() => folderInput.current?.click()}
            >
              {t('modules.upload')}
            </Button>
            <Button
              appearance="primary"
              icon={download.isPending ? <Spinner size="tiny" /> : <AddRegular />}
              disabled={disabled || busy || !source.trim()}
              onClick={addSource}
            >
              {t('modules.add')}
            </Button>
            <input
              ref={folderInput}
              className={classes.hidden}
              type="file"
              webkitdirectory=""
              onChange={(event) => {
                // Copied now: the input's file list empties with its value, before the upload reads it.
                const picked = [...(event.currentTarget.files ?? [])];
                if (picked.length) upload.mutate(picked);
                // The same folder can be picked again, e.g. after rebuilding it.
                event.currentTarget.value = '';
              }}
            />
          </div>
        </div>
      </PopoverSurface>
    </Popover>
  );

  const list = (
    <div className={classes.root}>
      {layout ? (
        rows.length > 0 && count
      ) : (
        <div className={classes.toolbar}>
          {count}
          {addButton}
        </div>
      )}

      {error && !adding && (
        <MessageBar
          layout="multiline"
          intent="error"
        >
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}

      <div
        className={classes.list}
        role="list"
        aria-label={t('modules.title')}
      >
        {!rows.length && <Caption1 className={classes.secondary}>{t('modules.empty')}</Caption1>}
        {rows.map((row) => (
          <div
            key={row.key}
            role="listitem"
            className={classes.row}
          >
            <ModuleDetails row={row} />
            {canCheck(row) && (
              <Tooltip
                content={t('modules.checkUpdates')}
                relationship="label"
              >
                <Button
                  appearance="subtle"
                  icon={
                    check.isPending && check.variables.key === row.key ? (
                      <Spinner size="tiny" />
                    ) : (
                      <ArrowSyncRegular />
                    )
                  }
                  disabled={disabled || busy}
                  onClick={() => check.mutate(row)}
                />
              </Tooltip>
            )}
            {onRemove && row.installed && (
              <Tooltip
                content={t('modules.removeLabel', { title: row.title })}
                relationship="label"
              >
                <Button
                  appearance="subtle"
                  icon={<DeleteRegular />}
                  disabled={disabled || busy}
                  onClick={() => onRemove(row)}
                />
              </Tooltip>
            )}
            <Switch
              aria-label={t('modules.table.select', { title: row.title })}
              checked={row.checked}
              disabled={disabled || busy}
              onChange={(_, data) => toggle(row, data.checked)}
            />
          </div>
        ))}
      </div>
    </div>
  );

  return layout ? layout({ add: addButton, list }) : list;
}

function ModuleVersion({ row }: { row: ModuleRow }) {
  const classes = useStyles();
  if (!row.version) return null;
  return (
    <Caption1 className={classes.version}>
      {row.installedVersion && row.installedVersion !== row.version && (
        <>
          <s>{row.installedVersion}</s>{' '}
        </>
      )}
      {row.version}
    </Caption1>
  );
}

function ModuleDetails({ row }: { row: ModuleRow }) {
  const { t } = useTranslation();
  const classes = useStyles();
  const replaced = row.installed && row.checked && !!(row.downloadId ?? row.upload);
  const pending =
    replaced || (!row.installed && row.checked)
      ? 'willInstall'
      : row.checked === row.enabled
        ? null
        : row.checked
          ? 'willEnable'
          : 'willDisable';
  const source = row.uploaded
    ? t('modules.uploaded', { name: row.uploaded })
    : sourceText(row.source);
  return (
    <div className={classes.module}>
      <span className={classes.titleLine}>
        <Text weight="semibold">{row.title}</Text>
        <ModuleVersion row={row} />
      </span>
      {row.description && <Caption1 className={classes.secondary}>{row.description}</Caption1>}
      {source && (
        <Caption1
          className={classes.source}
          title={source}
        >
          {source}
        </Caption1>
      )}
      {pending && <Caption1 className={classes.pending}>{t(`modules.table.${pending}`)}</Caption1>}
    </div>
  );
}
