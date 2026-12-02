import { useAuthOptions } from '@client/api/account/useAuthOptions';
import GitHubLogo from '@client/assets/github.svg?react';
import GoogleLogo from '@client/assets/google.svg?react';
import MicrosoftLogo from '@client/assets/microsoft.svg?react';
import type { OAuthProvider } from '@fumblevtt/server';
import { Button, Divider } from '@fluentui/react-components';
import { ShieldKeyhole20Regular } from '@fluentui/react-icons';
import type { FunctionComponent, SVGProps } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStyles } from './Auth.styles';

const LOGOS: Record<OAuthProvider, FunctionComponent<SVGProps<SVGSVGElement>>> = {
  google: GoogleLogo,
  github: GitHubLogo,
  microsoft: MicrosoftLogo,
  oidc: ShieldKeyhole20Regular,
};

interface OAuthButtonsProps {
  onChoose?: (provider: OAuthProvider) => void;
  disabled?: boolean;
}

export const oauthStartURL = (provider: OAuthProvider) => `/api/auth/oauth/${provider}`;

export function OAuthButtons({ onChoose, disabled }: OAuthButtonsProps) {
  const { t } = useTranslation();
  const classes = useAuthStyles();
  const providers = useAuthOptions().data?.providers;

  if (!providers?.length) return null;

  return (
    <div className={classes.providers}>
      <Divider>{t('auth.oauth.or')}</Divider>
      {providers.map(({ id, name }) => {
        const Logo = LOGOS[id];
        return (
          <Button
            key={id}
            {...(onChoose
              ? { onClick: () => onChoose(id) }
              : { as: 'a' as const, href: oauthStartURL(id) })}
            disabled={disabled}
            size="large"
            icon={
              <Logo
                className={classes.providerLogo}
                aria-hidden
              />
            }
          >
            {t('auth.oauth.continueWith', { provider: name })}
          </Button>
        );
      })}
    </div>
  );
}
