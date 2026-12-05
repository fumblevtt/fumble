import { makeStyles, mergeClasses } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

/** Where the divider meets the top and bottom edge, in percent of the width. */
const TOP = 58;
const BOTTOM = 42;

const useStyles = makeStyles({
  frame: {
    position: 'relative',
    aspectRatio: '16 / 10',
    overflow: 'hidden',
    borderRadius: '12px',
    border: '1px solid #2a3142',
    backgroundColor: '#10131c',
  },
  large: {
    borderRadius: '14px',
    border: '1px solid #3a2f3a',
    boxShadow: '0 40px 90px rgba(0, 0, 0, 0.55), 0 0 0 6px #171b27',
  },
  shot: {
    position: 'absolute',
    inset: 0,
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    objectPosition: 'top left',
  },
  light: { clipPath: `polygon(${TOP}% 0, 100% 0, 100% 100%, ${BOTTOM}% 100%)` },
  divider: { position: 'absolute', inset: 0, width: '100%', height: '100%' },
  badge: {
    position: 'absolute',
    padding: '4px 10px',
    borderRadius: '999px',
    fontSize: '12px',
    fontWeight: 600,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    '@media (max-width: 600px)': { padding: '2px 8px', fontSize: '10px' },
  },
  darkBadge: {
    left: '12px',
    bottom: '12px',
    backgroundColor: 'rgba(16, 19, 28, 0.85)',
    color: '#eef0f5',
  },
  lightBadge: {
    right: '12px',
    top: '12px',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    color: '#1b1b1f',
  },
});

/** One screen in both themes: dark on the left, light on the right, split by a slanted line. */
export function ThemeSplit({
  dark,
  light,
  alt,
  large = false,
}: {
  /** The same screen in the dark and in the light theme, at 16:10. */
  dark: string;
  light: string;
  alt: string;
  large?: boolean;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  return (
    <div className={mergeClasses(classes.frame, large && classes.large)}>
      <img
        className={classes.shot}
        src={dark}
        alt={t('welcome.themes', { screen: alt })}
        loading="lazy"
        decoding="async"
      />
      <img
        className={mergeClasses(classes.shot, classes.light)}
        src={light}
        alt=""
        loading="lazy"
        decoding="async"
      />
      <svg
        className={classes.divider}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden
      >
        <line
          x1={TOP}
          y1="0"
          x2={BOTTOM}
          y2="100"
          stroke="#ffffff"
          strokeOpacity="0.85"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        className={mergeClasses(classes.badge, classes.darkBadge)}
        aria-hidden
      >
        {t('welcome.dark')}
      </span>
      <span
        className={mergeClasses(classes.badge, classes.lightBadge)}
        aria-hidden
      >
        {t('welcome.light')}
      </span>
    </div>
  );
}
