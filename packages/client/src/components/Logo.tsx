import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';

const useStyles = makeStyles({
  mark: { flexShrink: 0, transform: 'rotate(-14deg)' },
  wordmark: { letterSpacing: '-0.02em', whiteSpace: 'nowrap' },
  name: { fontWeight: tokens.fontWeightBold },
  suffix: { fontWeight: tokens.fontWeightRegular, color: tokens.colorNeutralForeground3 },
});

/** The logo: a d20 that rolled a 1. Its colors stay the same in every theme. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  const classes = useStyles();
  return (
    <svg
      className={mergeClasses(classes.mark, className)}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden
    >
      <path
        d="M16 1.5 28.6 8.75v14.5L16 30.5 3.4 23.25V8.75Z"
        fill="#c73a2e"
        stroke="#ff8d7d"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M16 8.2 23.6 21.4H8.4Z"
        fill="#a82c22"
        stroke="#ffd0c8"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M16 1.5V8.2M3.4 8.75 16 8.2 28.6 8.75M3.4 8.75 8.4 21.4 3.4 23.25M28.6 8.75 23.6 21.4 28.6 23.25M8.4 21.4 16 30.5 23.6 21.4"
        fill="none"
        stroke="#ffd0c8"
        strokeWidth="1.1"
        strokeLinejoin="round"
        strokeOpacity="0.7"
      />
      <text
        x="16"
        y="19.6"
        textAnchor="middle"
        fontFamily="inherit"
        fontWeight="800"
        fontSize="8.5"
        fill="#ffffff"
      >
        1
      </text>
    </svg>
  );
}

/** "Fumble" in bold with a dimmer "VTT"; size and color come from the surrounding text. */
export function Wordmark({
  className,
  suffixClassName,
}: {
  className?: string;
  /** For surfaces that keep their own colors, such as the always-dark welcome page. */
  suffixClassName?: string;
}) {
  const classes = useStyles();
  return (
    <span className={mergeClasses(classes.wordmark, className)}>
      <span className={classes.name}>Fumble</span>
      <span className={mergeClasses(classes.suffix, suffixClassName)}>VTT</span>
    </span>
  );
}
