import { makeStyles, tokens } from '@fluentui/react-components';

const MOBILE = '@media (max-width: 600px)';
const NARROW = '@media (max-width: 860px)';

export const useWelcomeStyles = makeStyles({
  page: {
    display: 'grid',
    gridTemplateRows: 'auto 1fr',
    height: '100dvh',
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground1,
  },
  main: {
    overflowY: 'auto',
  },
  content: {
    boxSizing: 'border-box',
    maxWidth: '1200px',
    margin: '0 auto',
    padding: '72px 24px 64px',
    display: 'flex',
    flexDirection: 'column',
    gap: '72px',
    [MOBILE]: {
      padding: '32px 16px 48px',
      gap: '48px',
    },
  },

  hero: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
    alignItems: 'center',
    gap: '48px',
    [NARROW]: {
      gridTemplateColumns: 'minmax(0, 1fr)',
      gap: '32px',
    },
  },
  heroText: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: tokens.spacingVerticalL,
  },
  headline: {
    margin: 0,
    fontSize: '44px',
    lineHeight: '1.12',
    fontWeight: tokens.fontWeightBold,
    letterSpacing: '-0.01em',
    [MOBILE]: {
      fontSize: '34px',
    },
  },
  lead: {
    margin: 0,
    maxWidth: '520px',
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    color: tokens.colorNeutralForeground2,
  },
  ctas: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
    marginTop: tokens.spacingVerticalS,
  },
  inviteNote: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground3,
  },
  illustrationFrame: {
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    boxShadow: tokens.shadow16,
    overflow: 'hidden',
    transform: 'rotate(1.2deg)',
    [NARROW]: {
      transform: 'none',
    },
  },
  illustration: {
    display: 'block',
    width: '100%',
    height: 'auto',
  },

  features: {
    display: 'grid',
    // Fixed-width columns; `auto-fit` collapses unused ones so a wrapped row stays centered.
    gridTemplateColumns: 'repeat(auto-fit, minmax(0, 270px))',
    justifyContent: 'center',
    gap: tokens.spacingHorizontalXL,
  },
  feature: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalXL,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  featureIcon: {
    display: 'grid',
    placeItems: 'center',
    width: '40px',
    height: '40px',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontSize: '20px',
  },
  featureTitle: {
    margin: 0,
  },
  muted: {
    color: tokens.colorNeutralForeground3,
  },

  footer: {
    paddingTop: tokens.spacingVerticalXL,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground3,
    textAlign: 'center',
  },
});
