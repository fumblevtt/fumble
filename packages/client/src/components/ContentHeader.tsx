import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { createContext, type ReactNode, use } from 'react';
import { createPortal } from 'react-dom';

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    flexShrink: 0,
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    height: '36px',
    boxSizing: 'border-box',
    paddingLeft: tokens.spacingHorizontalXS,
    paddingRight: tokens.spacingHorizontalXS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
  },
  title: {
    flex: 1,
    minWidth: 0,
    paddingLeft: tokens.spacingHorizontalS,
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    paddingLeft: tokens.spacingHorizontalS,
    borderLeft: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
});

// Undefined where no card header is around, as in a popout window: the content then shows its own.
export const ContentHeaderSlot = createContext<HTMLElement | null | undefined>(undefined);

export function ContentHeaderBar({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const classes = useStyles();
  return <div className={mergeClasses(classes.bar, className)}>{children}</div>;
}

/** Puts the actions of the shown content into the card header, which already names the content. */
export function ContentHeader({ title, children }: { title: ReactNode; children: ReactNode }) {
  const classes = useStyles();
  const slot = use(ContentHeaderSlot);
  if (slot === undefined) {
    return (
      <ContentHeaderBar>
        <div className={classes.title}>{title}</div>
        {children}
      </ContentHeaderBar>
    );
  }
  return slot && createPortal(<div className={classes.actions}>{children}</div>, slot);
}
