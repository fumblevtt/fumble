import { useRingRgb } from '@client/utils/userAppearance';
import type { TokenAppearance } from '@fumblevtt/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { tokenImageQuery } from '../utils/tokenImage';

export function TokenPortrait({ token, size = 24 }: { token: TokenAppearance; size?: number }) {
  const { t } = useTranslation();
  const ringRgb = useRingRgb();
  const { data, isError } = useQuery(tokenImageQuery(token, ringRgb(token.ringColor)));
  if (data) {
    return (
      <img
        src={data.dataURL}
        alt=""
        width={size}
        height={size}
        draggable={false}
      />
    );
  }
  const label = isError ? t('tokens.errors.image') : token.name;
  return (
    <span
      aria-hidden
      title={label}
      style={{ width: size, height: size, display: 'inline-block' }}
    />
  );
}
