import { ContentHeaderBar, ContentHeaderSlot } from '@client/components/ContentHeader';
import { makeStyles, tokens } from '@fluentui/react-components';
import { type ReactNode, useState } from 'react';
import { ContentTabs } from './ContentTabs';

const useStyles = makeStyles({
  actions: {
    display: 'flex',
    flexShrink: 0,
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
});

/** One header for scenes, notes and sheets alike: what is shown on the left, its actions on the right. */
export function ContentCard({ className, children }: { className: string; children: ReactNode }) {
  const classes = useStyles();
  const [actions, setActions] = useState<HTMLElement | null>(null);
  return (
    <div className={className}>
      <ContentHeaderBar>
        <ContentTabs />
        <div
          ref={setActions}
          className={classes.actions}
        />
      </ContentHeaderBar>
      <ContentHeaderSlot value={actions}>{children}</ContentHeaderSlot>
    </div>
  );
}
