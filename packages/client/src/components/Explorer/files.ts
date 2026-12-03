import { isNoteMarkdown, isNoteText } from '@fumblevtt/shared';

export type DroppedFile = { type: string; name: string };

const AUDIO_CONTAINERS = new Set(['application/ogg', 'video/ogg', 'video/mp4', 'video/webm']);
const AUDIO_NAMES = /\.(mp3|ogg|oga|opus|wav|flac|m4a|aac|webm)$/i;
const NOT_TEXT =
  /^(audio|video|font)\/|^application\/(pdf|zip|gzip|octet-stream|msword|x-(7z|rar|tar|bzip|xz|zip|msdownload|executable|iso)|vnd\.)/;

const isUnknown = ({ type, name }: DroppedFile) => type === '' && name === '';

export const isImageFile = ({ type }: DroppedFile) => type.startsWith('image/');

export const isAudioFile = (file: DroppedFile) =>
  isUnknown(file) ||
  file.type.startsWith('audio/') ||
  AUDIO_CONTAINERS.has(file.type) ||
  AUDIO_NAMES.test(file.name);

export const isJsonFile = (file: DroppedFile) =>
  isUnknown(file) || file.type === 'application/json' || /\.json$/i.test(file.name);

export const isNoteFile = (file: DroppedFile) =>
  isImageFile(file) ||
  (file.name ? isNoteMarkdown(file.name) || isNoteText(file.name) : !NOT_TEXT.test(file.type));

export function fileTypesOf(transfer: DataTransfer): DroppedFile[] {
  return [...transfer.items].flatMap((item) =>
    item.kind === 'file' ? [{ type: item.type, name: '' }] : [],
  );
}
