import { Body1, Title2 } from '@fluentui/react-components';
import type React from 'react';
import { AppHeader } from '@client/components/AppHeader/AppHeader';
import { LogoMark } from '@client/components/Logo';
import { useAuthStyles } from './Auth.styles';

export interface AuthLayoutProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  const classes = useAuthStyles();

  return (
    <div className={classes.page}>
      <AppHeader />
      <main className={classes.main}>
        <div className={classes.card}>
          <div className={classes.intro}>
            <LogoMark
              size={48}
              className={classes.mark}
            />
            <Title2
              as="h1"
              className={classes.title}
            >
              {title}
            </Title2>
            {subtitle && <Body1 className={classes.muted}>{subtitle}</Body1>}
          </div>

          {children}

          {footer && <div className={classes.footer}>{footer}</div>}
        </div>
      </main>
    </div>
  );
}
