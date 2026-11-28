import { Divider, makeStyles, tokens } from '@fluentui/react-components';

const useStyles = makeStyles({
  page: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    display: 'grid',
    gridTemplateColumns: '100%',
    gridTemplateRows: 'auto 1fr auto',
    maxHeight: '100dvh',
  },
  container: {
    backgroundColor: tokens.colorNeutralBackground3,
    boxShadow: tokens.shadow8,
    width: '100%',
    height: '100%',
    overflow: 'auto',
  },
  header: {
    backgroundColor: tokens.colorNeutralBackground1,
    width: '100%',
    boxShadow: tokens.shadow4,
    zIndex: 10,
  },
  headerInner: {
    boxSizing: 'border-box',
    padding: tokens.spacingHorizontalL,
    maxWidth: '800px',
    margin: '0 auto',
  },

  footer: {
    backgroundColor: tokens.colorNeutralBackground1,
  },
  footerInner: {
    boxSizing: 'border-box',
    height: '44px',
    padding: `${tokens.spacingHorizontalS} ${tokens.spacingHorizontalL}`,
    maxWidth: '800px',
    margin: '0 auto',
  },
});

export interface BaseLayoutProps {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}
export function BaseLayout({ children, header, footer }: BaseLayoutProps) {
  const classes = useStyles();
  return (
    <div className={classes.page}>
      {header && (
        <div className={classes.header}>
          <div className={classes.headerInner}>{header}</div>
          <Divider />
        </div>
      )}
      <div className={classes.container}>{children}</div>
      {footer && (
        <div className={classes.footer}>
          <Divider />
          <div className={classes.footerInner}>{footer}</div>
        </div>
      )}
    </div>
  );
}
