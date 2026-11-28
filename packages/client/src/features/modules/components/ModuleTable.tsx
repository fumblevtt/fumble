import type { ModuleDownloads, ModuleSource } from '@client/api/modules';
import { moduleSource, ModuleSourceField } from '@client/components/ModuleSourceField';
import { showToast } from '@client/components/Toast/toast.service';
import {
  Button,
  Caption1,
  createTableColumn,
  makeStyles,
  Spinner,
  Table,
  TableBody,
  TableCell,
  type TableColumnId,
  TableHeader,
  TableHeaderCell,
  TableRow,
  TableSelectionCell,
  Text,
  tokens,
  Tooltip,
  useTableFeatures,
  useTableSort,
} from '@fluentui/react-components';
import { AddRegular, ArrowSyncRegular, FolderArrowUpRegular } from '@fluentui/react-icons';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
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
  root: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  table: { tableLayout: 'auto' },
  check: { width: '44px' },
  module: {
    display: 'flex',
    flexDirection: 'column',
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalXS,
    minWidth: 0,
  },
  secondary: { color: tokens.colorNeutralForeground3 },
  version: { width: '96px', whiteSpace: 'nowrap' },
  source: {
    display: 'block',
    maxWidth: '240px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.colorNeutralForeground3,
  },
  actions: { width: '44px' },
  add: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  addButtons: { display: 'flex', gap: tokens.spacingHorizontalS },
  hidden: { display: 'none' },
});

const sourceOf = (row: ModuleRow) => row.uploaded ?? sourceText(row.source);

const COLUMNS = [
  createTableColumn<ModuleRow>({
    columnId: 'name',
    compare: (a, b) => a.title.localeCompare(b.title),
  }),
  createTableColumn<ModuleRow>({
    columnId: 'version',
    compare: (a, b) =>
      (a.version ?? '').localeCompare(b.version ?? '', undefined, { numeric: true }),
  }),
  createTableColumn<ModuleRow>({
    columnId: 'source',
    compare: (a, b) => sourceOf(a).localeCompare(sourceOf(b)),
  }),
];

declare module 'react' {
  interface InputHTMLAttributes<T> {
    /** Picks a folder instead of files (all browsers, despite the prefix). */
    webkitdirectory?: string;
  }
}

type ModuleTableProps = {
  rows: ModuleRow[];
  selection: ModuleSelection;
  onChange: (selection: ModuleSelection) => void;
  downloads: ModuleDownloads;
  disabled?: boolean;
};

export function ModuleTable({ rows, selection, onChange, downloads, disabled }: ModuleTableProps) {
  const { t } = useTranslation();
  const classes = useStyles();
  const [source, setSource] = useState('');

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
    onSuccess: (module) => onChange(addModule(selection, module)),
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
    !!downloads.check && row.installed && !row.uploaded && !row.downloadId && !row.upload;

  // Downloads not saved by the time the table closes are cancelled; saved ones are skipped.
  const discardDownloads = useEffectEvent(() => {
    const ids = downloadIds(selection);
    if (ids.length) void downloads.discard(ids);
  });
  useEffect(() => () => discardDownloads(), []);

  const sourceLabel = (row: ModuleRow) =>
    row.uploaded ? t('modules.uploaded', { name: row.uploaded }) : sourceText(row.source);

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
    if (source.trim()) add(moduleSource(source), () => setSource(''));
  };

  const toggle = (row: ModuleRow, checked: boolean) => {
    if (checked && !row.installed && !row.downloadId) add(row.source);
    else onChange(toggleModule(selection, row.key, checked));
  };

  const checkedCount = rows.filter((row) => row.checked).length;
  const allChecked = rows.length > 0 && checkedCount === rows.length;
  const toggleAll = async () => {
    let next = selection;
    for (const row of rows.filter((candidate) => candidate.checked === allChecked)) {
      if (allChecked || row.installed || row.downloadId) {
        next = toggleModule(next, row.key, !allChecked);
        continue;
      }
      const module = await download.mutateAsync(row.source).catch(() => null);
      if (!module) break;
      next = addModule(next, { ...module, source: row.source });
    }
    onChange(next);
  };

  const {
    getRows,
    sort: { getSortDirection, toggleColumnSort, sort },
  } = useTableFeatures({ columns: COLUMNS, items: rows }, [
    useTableSort({ defaultSortState: { sortColumn: 'name', sortDirection: 'ascending' } }),
  ]);
  const sortable = (columnId: TableColumnId) => ({
    sortDirection: getSortDirection(columnId),
    onClick: (event: React.MouseEvent) => toggleColumnSort(event, columnId),
  });

  return (
    <div className={classes.root}>
      <Table
        className={classes.table}
        size="small"
        sortable
        aria-label={t('modules.title')}
      >
        <TableHeader>
          <TableRow>
            <TableSelectionCell
              checked={allChecked ? true : checkedCount > 0 ? 'mixed' : false}
              checkboxIndicator={{
                'aria-label': t('modules.table.selectAll'),
                disabled: disabled || busy || !rows.length,
              }}
              onClick={() => {
                if (!disabled && !busy && rows.length) void toggleAll();
              }}
            />
            <TableHeaderCell {...sortable('name')}>{t('modules.table.name')}</TableHeaderCell>
            <TableHeaderCell
              className={classes.version}
              {...sortable('version')}
            >
              {t('modules.table.version')}
            </TableHeaderCell>
            <TableHeaderCell {...sortable('source')}>{t('modules.table.source')}</TableHeaderCell>
            {downloads.check && <TableHeaderCell className={classes.actions} />}
          </TableRow>
        </TableHeader>
        <TableBody>
          {!rows.length && (
            <TableRow>
              <TableCell colSpan={downloads.check ? 5 : 4}>
                <Caption1 className={classes.secondary}>{t('modules.empty')}</Caption1>
              </TableCell>
            </TableRow>
          )}
          {sort(getRows()).map(({ item: row }) => (
            <TableRow
              key={row.key}
              appearance={row.checked ? 'brand' : 'none'}
              aria-selected={row.checked}
            >
              <TableSelectionCell
                checked={row.checked}
                checkboxIndicator={{
                  'aria-label': t('modules.table.select', { title: row.title }),
                  disabled: disabled || busy,
                }}
                onClick={() => {
                  if (!disabled && !busy) toggle(row, !row.checked);
                }}
              />
              <TableCell>
                <ModuleDetails row={row} />
              </TableCell>
              <TableCell className={classes.version}>
                <Caption1>
                  {row.installedVersion && row.installedVersion !== row.version && (
                    <s className={classes.secondary}>{row.installedVersion}</s>
                  )}{' '}
                  {row.version ?? '—'}
                </Caption1>
              </TableCell>
              <TableCell>
                <Caption1
                  className={classes.source}
                  title={sourceLabel(row)}
                >
                  {sourceLabel(row)}
                </Caption1>
              </TableCell>
              {downloads.check && (
                <TableCell>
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
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div
        className={classes.add}
        // Enter in the field adds the link, and does not submit a form around the table.
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
          event.preventDefault();
          addSource();
        }}
      >
        <ModuleSourceField
          value={source}
          onChange={setSource}
          error={download.error?.message ?? upload.error?.message}
        />
        <div className={classes.addButtons}>
          <Button
            icon={download.isPending ? <Spinner size="tiny" /> : <AddRegular />}
            disabled={disabled || busy || !source.trim()}
            onClick={addSource}
          >
            {t('modules.add')}
          </Button>
          <Button
            icon={upload.isPending ? <Spinner size="tiny" /> : <FolderArrowUpRegular />}
            disabled={disabled || busy}
            onClick={() => folderInput.current?.click()}
          >
            {t('modules.upload')}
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
    </div>
  );
}

function ModuleDetails({ row }: { row: ModuleRow }) {
  const { t } = useTranslation();
  const classes = useStyles();
  const replaced = row.installed && row.checked && !!(row.downloadId ?? row.upload);
  const pending = row.checked !== row.installed || replaced;
  return (
    <div className={classes.module}>
      <Text weight="semibold">{row.title}</Text>
      {row.description && <Caption1 className={classes.secondary}>{row.description}</Caption1>}
      {pending && (
        <Caption1 className={classes.secondary}>
          {row.checked ? t('modules.table.willInstall') : t('modules.table.willRemove')}
        </Caption1>
      )}
    </div>
  );
}
