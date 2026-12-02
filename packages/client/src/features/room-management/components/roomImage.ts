import i18n from '@client/lib/i18n';
import { cropImage } from '@client/utils/userAppearance';
import type { ImageCrop } from '@fumblevtt/shared';

export const BANNER_ASPECT = 2;
const BANNER_WIDTH = 1600;
/** Under this, a banner may look blurry where it shows largest, on the join page. */
export const BANNER_MIN_WIDTH = 1000;

export type RoomImage = { url: string; crop: ImageCrop; file?: Blob };

export async function toBannerFile({ url, crop, file }: RoomImage): Promise<File> {
  const original =
    file ?? (await fetch(url).then((response) => (response.ok ? response.blob() : null)));
  const banner =
    original &&
    (await cropImage(original, crop, { aspect: BANNER_ASPECT, maxWidth: BANNER_WIDTH }));
  if (!banner) throw new Error(i18n.t('roomCard.form.imageInvalid'));
  // The server stores the image under the file name's extension.
  return new File([banner], `banner.${banner.type.replace('image/', '')}`, { type: banner.type });
}
