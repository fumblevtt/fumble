import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { type EmbedResolver, renderMarkdown } from '../utils/render';

const CALLOUT_COLORS = {
  blue: tokens.colorPaletteBlueForeground2,
  teal: tokens.colorPaletteTealForeground2,
  green: tokens.colorPaletteGreenForeground1,
  yellow: tokens.colorPaletteMarigoldForeground1,
  orange: tokens.colorPaletteDarkOrangeForeground1,
  red: tokens.colorPaletteRedForeground1,
  purple: tokens.colorPalettePurpleForeground2,
  gray: tokens.colorNeutralForeground3,
};

const useStyles = makeStyles({
  root: {
    boxSizing: 'border-box',
    padding: '24px 32px 64px',
    fontFamily: tokens.fontFamilyBase,
    fontSize: '15px',
    lineHeight: 1.6,
    color: tokens.colorNeutralForeground1,
    overflowWrap: 'break-word',
    userSelect: 'text',

    '& > :first-child': { marginTop: 0 },
    '& p, & ul, & ol, & blockquote, & pre, & table, & .callout': {
      marginTop: 0,
      marginBottom: '1em',
    },
    '& h1, & h2, & h3, & h4, & h5, & h6': {
      fontWeight: tokens.fontWeightSemibold,
      lineHeight: 1.25,
      marginTop: '1.4em',
      marginBottom: '0.5em',
    },
    '& h1': { fontSize: '1.9em' },
    '& h2': {
      fontSize: '1.55em',
      paddingBottom: '0.2em',
      borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    },
    '& h3': { fontSize: '1.3em' },
    '& h4': { fontSize: '1.15em' },
    '& h5': { fontSize: '1em' },
    '& h6': { fontSize: '0.9em', color: tokens.colorNeutralForeground3 },

    '& a': {
      color: tokens.colorBrandForegroundLink,
      textDecoration: 'underline',
      textDecorationColor: `color-mix(in srgb, ${tokens.colorBrandForegroundLink} 40%, transparent)`,
      cursor: 'pointer',
    },
    '& a:hover': { color: tokens.colorBrandForegroundLinkHover },
    '& a.internal-link': { textDecoration: 'none' },
    '& a.internal-link:hover': { textDecoration: 'underline' },
    '& a.is-unresolved': { opacity: 0.6 },

    '& mark': {
      backgroundColor: `color-mix(in srgb, ${tokens.colorPaletteYellowBackground3} 45%, transparent)`,
      color: 'inherit',
      paddingLeft: '2px',
      paddingRight: '2px',
      borderRadius: '2px',
    },
    '& ul, & ol': { paddingLeft: '1.6em' },
    '& li > ul, & li > ol': { marginBottom: 0 },
    '& li:has(> input[type="checkbox"])': { listStyleType: 'none', marginLeft: '-1.4em' },
    '& input[type="checkbox"]': { marginRight: '0.4em', verticalAlign: 'middle' },
    '& hr': {
      border: 'none',
      borderTop: `1px solid ${tokens.colorNeutralStroke1}`,
      marginTop: '2em',
      marginBottom: '2em',
    },
    '& blockquote': {
      marginLeft: 0,
      marginRight: 0,
      paddingLeft: '1em',
      borderLeft: `3px solid ${tokens.colorBrandStroke1}`,
      color: tokens.colorNeutralForeground2,
    },
    '& code': {
      fontFamily: tokens.fontFamilyMonospace,
      fontSize: '0.88em',
      padding: '0.1em 0.3em',
      borderRadius: tokens.borderRadiusSmall,
      backgroundColor: tokens.colorNeutralBackground3,
    },
    '& pre': {
      padding: '12px 16px',
      overflowX: 'auto',
      borderRadius: tokens.borderRadiusMedium,
      backgroundColor: tokens.colorNeutralBackground3,
    },
    '& pre code': { padding: 0, fontSize: '0.85em', backgroundColor: 'transparent' },
    '& img': { maxWidth: '100%', borderRadius: tokens.borderRadiusMedium },
    '& table': { borderCollapse: 'collapse', display: 'block', overflowX: 'auto' },
    '& th, & td': {
      padding: '6px 12px',
      border: `1px solid ${tokens.colorNeutralStroke2}`,
      textAlign: 'left',
    },
    '& th': {
      fontWeight: tokens.fontWeightSemibold,
      backgroundColor: tokens.colorNeutralBackground3,
    },

    '& .callout': {
      '--callout-color': CALLOUT_COLORS.blue,
      padding: '10px 14px',
      borderRadius: tokens.borderRadiusMedium,
      borderLeft: '3px solid var(--callout-color)',
      backgroundColor: 'color-mix(in srgb, var(--callout-color) 10%, transparent)',
    },
    ...Object.fromEntries(
      Object.entries(CALLOUT_COLORS).map(([name, color]) => [
        `& .callout[data-callout-color="${name}"]`,
        { '--callout-color': color },
      ]),
    ),
    '& .callout-title': {
      fontWeight: tokens.fontWeightSemibold,
      color: 'var(--callout-color)',
    },
    '& .callout-content': { marginTop: '6px' },
    '& .callout-content > :last-child': { marginBottom: 0 },
  },
  empty: {
    color: tokens.colorNeutralForeground4,
    fontStyle: 'italic',
  },
});

export interface MarkdownPreviewProps {
  markdown: string;
  className?: string;
  linkExists?: (target: string) => boolean;
  resolveEmbed?: EmbedResolver;
  onOpenLink?: (target: string) => void;
}

export function MarkdownPreview({
  markdown,
  className,
  linkExists,
  resolveEmbed,
  onOpenLink,
}: MarkdownPreviewProps) {
  const { t } = useTranslation();
  const classes = useStyles();
  const html = useMemo(
    () => renderMarkdown(markdown, { linkExists, resolveEmbed }),
    [markdown, linkExists, resolveEmbed],
  );

  if (!markdown.trim()) {
    return (
      <div className={mergeClasses(classes.root, classes.empty, className)}>
        {t('notes.preview.empty')}
      </div>
    );
  }

  return (
    <div
      className={mergeClasses(classes.root, className)}
      // Sanitized by renderMarkdown.
      dangerouslySetInnerHTML={{ __html: html }}
      onClick={(event) => {
        const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-wikilink]');
        if (!link) return;
        event.preventDefault();
        onOpenLink?.(link.dataset.wikilink ?? '');
      }}
    />
  );
}
