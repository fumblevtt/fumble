import { mergeClasses } from '@fluentui/react-components';
import { Link } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useAuthOptions } from '@client/api/account/useAuthOptions';
import boardDark from '@client/assets/welcome/board-dark.webp';
import boardLight from '@client/assets/welcome/board-light.webp';
import joinDark from '@client/assets/welcome/join-dark.webp';
import joinLight from '@client/assets/welcome/join-light.webp';
import lobbyDark from '@client/assets/welcome/lobby-dark.webp';
import lobbyLight from '@client/assets/welcome/lobby-light.webp';
import sheetDark from '@client/assets/welcome/sheet-dark.webp';
import sheetLight from '@client/assets/welcome/sheet-light.webp';
import { LogoMark, Wordmark } from '@client/components/Logo';
import { ThemeSplit } from './ThemeSplit';
import { useWelcomeStyles } from './Welcome.styles';

/** A session night as a turn order: each step rolls lower, and the last one is a fumble. */
const STEPS = [
  { id: 'prepare', roll: 20, dark: lobbyDark, light: lobbyLight },
  { id: 'modules', roll: 14, dark: sheetDark, light: sheetLight },
  { id: 'invite', roll: 9, dark: joinDark, light: joinLight },
  { id: 'play', roll: 1, dark: boardDark, light: boardLight },
] as const;

const sectionId = (id: string) => `welcome-${id}`;

/** Scrolls inside the page's own scroll area instead of changing the route's URL. */
function jumpTo(event: MouseEvent<HTMLAnchorElement>, id: string) {
  const target = document.getElementById(sectionId(id));
  if (!target) return;
  event.preventDefault();
  target.scrollIntoView({ block: 'start' });
  target.focus({ preventScroll: true });
}

export function Welcome() {
  const { t } = useTranslation();
  const classes = useWelcomeStyles();
  const signUpEnabled = useAuthOptions().data?.signUpEnabled ?? false;

  const primaryAction = signUpEnabled ? (
    <Link
      to="/register"
      className={classes.primary}
    >
      {t('welcome.register')}
    </Link>
  ) : (
    <Link
      to="/login"
      className={classes.primary}
    >
      {t('welcome.login')}
    </Link>
  );

  return (
    <div className={classes.page}>
      <header className={classes.header}>
        <Link
          to="/"
          className={classes.brand}
          aria-label={t('welcome.home')}
        >
          <LogoMark size={36} />
          <Wordmark suffixClassName={classes.brandSuffix} />
        </Link>
        <Link
          to="/login"
          className={classes.headerLogin}
        >
          {t('welcome.login')}
        </Link>
      </header>

      <main className={classes.main}>
        <section className={classes.hero}>
          <div className={classes.heroText}>
            <h1 className={classes.headline}>
              <Trans
                i18nKey="welcome.headline"
                components={{ br: <br />, word: <span className={classes.headlineWord} /> }}
              />
            </h1>
            <p className={classes.lead}>{t('welcome.lead')}</p>
            <div className={classes.ctas}>
              {primaryAction}
              {signUpEnabled && (
                <Link
                  to="/login"
                  className={classes.secondary}
                >
                  {t('welcome.login')}
                </Link>
              )}
            </div>
            <p className={classes.inviteNote}>{t('welcome.inviteNote')}</p>
          </div>

          <nav
            className={classes.turnOrder}
            aria-labelledby="welcome-turn-order"
          >
            <p
              id="welcome-turn-order"
              className={classes.turnOrderTitle}
            >
              {t('welcome.turnOrder')}
            </p>
            <ol className={classes.turnList}>
              {STEPS.map((step) => {
                const current = step.roll === 1;
                return (
                  <li key={step.id}>
                    <a
                      href={`#${sectionId(step.id)}`}
                      className={mergeClasses(classes.turn, current && classes.turnCurrent)}
                      onClick={(event) => jumpTo(event, step.id)}
                    >
                      <span
                        className={mergeClasses(
                          classes.turnRoll,
                          current && classes.turnRollCurrent,
                        )}
                        aria-hidden
                      >
                        {step.roll}
                      </span>
                      <span className={classes.turnName}>
                        {t(`welcome.steps.${step.id}.title`)}
                      </span>
                      {current && <span className={classes.yourTurn}>{t('welcome.yourTurn')}</span>}
                    </a>
                  </li>
                );
              })}
            </ol>
          </nav>
        </section>

        {STEPS.map((step) => {
          const play = step.roll === 1;
          return (
            <section
              key={step.id}
              id={sectionId(step.id)}
              tabIndex={-1}
              aria-labelledby={`${sectionId(step.id)}-title`}
              className={play ? classes.stepPlay : classes.step}
            >
              <div className={mergeClasses(classes.stepInner, play && classes.stepPlayInner)}>
                <p
                  className={mergeClasses(classes.roll, play && classes.rollPlay)}
                  aria-hidden
                >
                  {step.roll}
                </p>
                <div className={classes.stepText}>
                  <h2
                    id={`${sectionId(step.id)}-title`}
                    className={mergeClasses(classes.stepTitle, play && classes.stepTitlePlay)}
                  >
                    {t(`welcome.steps.${step.id}.title`)}
                  </h2>
                  <p className={classes.stepBody}>{t(`welcome.steps.${step.id}.text`)}</p>
                </div>
                <div className={mergeClasses(classes.stepShot, play && classes.playShot)}>
                  <ThemeSplit
                    dark={step.dark}
                    light={step.light}
                    alt={t(`welcome.steps.${step.id}.shot`)}
                    large={play}
                  />
                </div>
              </div>
            </section>
          );
        })}

        <section className={classes.closing}>
          <h2 className={classes.closingTitle}>{t('welcome.closing')}</h2>
          {primaryAction}
          <p className={classes.footer}>
            <Wordmark suffixClassName={classes.footerSuffix} />
          </p>
        </section>
      </main>
    </div>
  );
}
