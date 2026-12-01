import { folderLabel, type TreeItemPosition } from '@client/components/Explorer/tree';
import { TreeRow } from '@client/components/Explorer/TreeRow';
import { makeStyles, tokens } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

const RADIUS = 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const useStyles = makeStyles({
  ring: { width: '16px', height: '16px', transform: 'rotate(-90deg)' },
  track: { stroke: tokens.colorNeutralStroke2 },
  fill: {
    stroke: tokens.colorBrandForeground1,
    transitionProperty: 'stroke-dashoffset',
    transitionDuration: tokens.durationNormal,
  },
  name: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.colorNeutralForeground3,
  },
});

export type AudioUpload = { id: string; name: string; parentPath: string | null; progress: number };

export function UploadProgressRing({ name, progress }: { name: string; progress: number }) {
  const { t } = useTranslation();
  const classes = useStyles();
  const percent = Math.round(progress * 100);
  return (
    <svg
      className={classes.ring}
      viewBox="0 0 16 16"
      role="progressbar"
      aria-label={t('audio.uploading', { name: name })}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <circle
        className={classes.track}
        cx="8"
        cy="8"
        r={RADIUS}
        fill="none"
        strokeWidth="2"
      />
      <circle
        className={classes.fill}
        cx="8"
        cy="8"
        r={RADIUS}
        fill="none"
        strokeWidth="2"
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
      />
    </svg>
  );
}

export function AudioUploadRow({
  item,
  upload,
  searching,
}: {
  item: TreeItemPosition & { path: string };
  upload: AudioUpload;
  searching: boolean;
}) {
  const classes = useStyles();

  return (
    <TreeRow
      value={item.path}
      parentValue={searching ? undefined : (upload.parentPath ?? undefined)}
      aria-posinset={item.siblingPos}
      aria-setsize={item.siblingCount}
      level={item.level}
      isFolder={false}
      description={searching ? folderLabel(upload.parentPath) : undefined}
      icon={
        <UploadProgressRing
          name={upload.name}
          progress={upload.progress}
        />
      }
    >
      <span className={classes.name}>{upload.name}</span>
    </TreeRow>
  );
}
