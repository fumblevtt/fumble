import type React from 'react';
import { Image, mergeClasses } from '@fluentui/react-components';
import { getRoomImageSrc } from '@client/utils/roomImage';
import { useRoomCardStyles } from './RoomCard.styles';

export interface RoomCoverProps {
  image?: string | null;
  className?: string;
  style?: React.CSSProperties;
}

export function RoomCover({ image, className, style }: RoomCoverProps) {
  const classes = useRoomCardStyles();

  return (
    <div
      className={mergeClasses(classes.cover, className)}
      style={style}
    >
      {image ? (
        <Image
          className={classes.coverImage}
          src={getRoomImageSrc(image)}
          alt=""
          fit="cover"
        />
      ) : (
        <div
          className={classes.pattern}
          aria-hidden
        />
      )}
    </div>
  );
}
