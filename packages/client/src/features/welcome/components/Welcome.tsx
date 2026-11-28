import { Body1, Button, Caption1, Image, Subtitle2 } from '@fluentui/react-components';
import {
  Edit24Regular,
  Layer24Regular,
  Link16Regular,
  Link24Regular,
  PeopleTeam24Regular,
} from '@fluentui/react-icons';
import { useNavigate } from '@tanstack/react-router';
import type React from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthOptions } from '@client/api/account/useAuthOptions';
import { AppHeader } from '@client/components/AppHeader/AppHeader';
import { useWelcomeStyles } from './Welcome.styles';

const FEATURES: { icon: React.ReactNode; title: string; text: string }[] = [
  {
    icon: <Edit24Regular />,
    title: 'welcome.features.draw.title',
    text: 'welcome.features.draw.text',
  },
  {
    icon: <Layer24Regular />,
    title: 'welcome.features.scenes.title',
    text: 'welcome.features.scenes.text',
  },
  {
    icon: <Link24Regular />,
    title: 'welcome.features.invites.title',
    text: 'welcome.features.invites.text',
  },
  {
    icon: <PeopleTeam24Regular />,
    title: 'welcome.features.roles.title',
    text: 'welcome.features.roles.text',
  },
];

export function Welcome() {
  const { t } = useTranslation();
  const classes = useWelcomeStyles();
  const navigate = useNavigate();
  const signUpEnabled = useAuthOptions().data?.signUpEnabled ?? false;

  return (
    <div className={classes.page}>
      <AppHeader
        actions={
          <Button
            appearance="subtle"
            onClick={() => navigate({ to: '/login' })}
          >
            {t('welcome.login')}
          </Button>
        }
      />

      <main className={classes.main}>
        <div className={classes.content}>
          <section className={classes.hero}>
            <div className={classes.heroText}>
              <h1 className={classes.headline}>{t('welcome.headline')}</h1>
              <p className={classes.lead}>{t('welcome.lead')}</p>
              <div className={classes.ctas}>
                {signUpEnabled && (
                  <Button
                    appearance="primary"
                    size="large"
                    onClick={() => navigate({ to: '/register' })}
                  >
                    {t('welcome.register')}
                  </Button>
                )}
                <Button
                  appearance={signUpEnabled ? 'secondary' : 'primary'}
                  size="large"
                  onClick={() => navigate({ to: '/login' })}
                >
                  {t('welcome.login')}
                </Button>
              </div>
              <Caption1 className={classes.inviteNote}>
                <Link16Regular />
                {t('welcome.inviteNote')}
              </Caption1>
            </div>

            <div className={classes.illustrationFrame}>
              <Image src="/assets/banner_transparent.png" />
            </div>
          </section>

          <section
            className={classes.features}
            aria-label={t('welcome.features.label')}
          >
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className={classes.feature}
              >
                <span
                  className={classes.featureIcon}
                  aria-hidden
                >
                  {feature.icon}
                </span>
                <Subtitle2
                  as="h2"
                  className={classes.featureTitle}
                >
                  {t(feature.title)}
                </Subtitle2>
                <Body1 className={classes.muted}>{t(feature.text)}</Body1>
              </div>
            ))}
          </section>

          <footer className={classes.footer}>
            <Caption1>FumbleVTT</Caption1>
          </footer>
        </div>
      </main>
    </div>
  );
}
