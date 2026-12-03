import { Caption1, Subtitle1 } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { useRoomManagementStyles } from './RoomManagement.styles';

/** A section's title, subtitle and actions, then its content, which scrolls unless `flush`. */
export function SectionLayout({
  title,
  subtitle,
  actions,
  flush,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  /** The content lays out its own scrolling. */
  flush?: boolean;
  children: ReactNode;
}) {
  const classes = useRoomManagementStyles();
  return (
    <>
      <div className={classes.sectionHeader}>
        <div className={classes.sectionText}>
          <Subtitle1
            as="h3"
            className={classes.sectionTitle}
          >
            {title}
          </Subtitle1>
          {subtitle && <Caption1 className={classes.sectionSubtitle}>{subtitle}</Caption1>}
        </div>
        {actions && <div className={classes.sectionActions}>{actions}</div>}
      </div>
      <div
        className={flush ? classes.sectionBodyFlush : classes.sectionBody}
        data-scroll-memory="body"
      >
        {children}
      </div>
    </>
  );
}
