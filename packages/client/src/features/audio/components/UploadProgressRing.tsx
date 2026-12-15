import { makeStyles, tokens } from '@fluentui/react-components';
import { transition } from '@client/lib/motion';
import { useTranslation } from 'react-i18next';

const RADIUS = 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const useStyles = makeStyles({
  ring: { width: '16px', height: '16px', transform: 'rotate(-90deg)' },
  track: { stroke: tokens.colorNeutralStroke2 },
  fill: {
    stroke: tokens.colorBrandForeground1,
    ...transition('stroke-dashoffset', tokens.durationNormal),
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
