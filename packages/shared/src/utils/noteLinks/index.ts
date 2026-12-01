export type NoteLinkSyntax = 'wiki' | 'markdown' | 'app';
export type NoteLinkKind = 'link' | 'embed';

export type NoteLink = {
  kind: NoteLinkKind;
  syntax: NoteLinkSyntax;
  target: string;
  from: number;
  to: number;
};

export type LinkableEntry = { id: string | null; path: string; isFolder: boolean };

const APP_NOTE_LINK = /^fumble:\/\/note\/([\w-]+)$/;
const SCHEME = /^[a-z][a-z\d+.-]*:/i;
const WIKI = /(!?)\[\[([^[\]\n]+)\]\]/dg;
const MARKDOWN = /(!?)\[[^\]\n]*\]\(\s*(<[^>\n]*>|[^\s()]+)(?:\s+"[^"\n]*")?\s*\)/dg;
const BARE_APP = /fumble:\/\/note\/[\w-]+/g;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const INLINE_CODE = /(`+)[^\n]*?\1/g;

function maskCode(content: string): string {
  const lines = content.split('\n');
  let fence: string | null = null;
  const masked = lines.map((line) => {
    const marker = FENCE.exec(line)?.[1];
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      return ' '.repeat(line.length);
    }
    if (marker) {
      fence = marker;
      return ' '.repeat(line.length);
    }
    return line;
  });
  return masked.join('\n').replace(INLINE_CODE, (match) => ' '.repeat(match.length));
}

const overlaps = (ranges: readonly [number, number][], from: number, to: number) =>
  ranges.some(([start, end]) => from < end && to > start);

export function parseNoteLinks(content: string): NoteLink[] {
  const text = maskCode(content);
  const links: NoteLink[] = [];
  const covered: [number, number][] = [];

  for (const match of text.matchAll(WIKI)) {
    const [start, end] = match.indices?.[2] ?? [0, 0];
    const inner = content.slice(start, end);
    const cut = inner.search(/[|#^]/);
    const raw = cut < 0 ? inner : inner.slice(0, cut);
    const leading = raw.length - raw.trimStart().length;
    const target = raw.trim();
    if (!target) continue;
    links.push({
      kind: match[1] ? 'embed' : 'link',
      syntax: 'wiki',
      target,
      from: start + leading,
      to: start + leading + target.length,
    });
    covered.push(match.indices?.[0] ?? [start, end]);
  }

  for (const match of text.matchAll(MARKDOWN)) {
    const [start, end] = match.indices?.[2] ?? [0, 0];
    const raw = content.slice(start, end);
    const angled = raw.startsWith('<') && raw.endsWith('>');
    const url = angled ? raw.slice(1, -1) : raw;
    const from = angled ? start + 1 : start;
    const kind = match[1] ? 'embed' : 'link';
    covered.push(match.indices?.[0] ?? [start, end]);
    if (APP_NOTE_LINK.test(url)) {
      links.push({ kind, syntax: 'app', target: url, from, to: from + url.length });
      continue;
    }
    if (SCHEME.test(url) || url.startsWith('#')) continue;
    links.push({ kind, syntax: 'markdown', target: url, from, to: from + url.length });
  }

  for (const match of text.matchAll(BARE_APP)) {
    const from = match.index;
    const to = from + match[0].length;
    if (overlaps(covered, from, to)) continue;
    links.push({ kind: 'link', syntax: 'app', target: match[0], from, to });
  }

  return links.toSorted((a, b) => a.from - b.from);
}

export const NOTE_ASSETS_FOLDER = '_assets';

export const isNoteAttachment = (path: string) => !/\.md$/i.test(path);

const lower = (value: string) => value.toLowerCase();
const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/'));
const fileNameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const withoutMarkdownExtension = (path: string) => path.replace(/\.md$/i, '');

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function normalizePath(path: string): string | null {
  const segments: string[] = [];
  for (const segment of path.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      if (!segments.length) return null;
      segments.pop();
    } else segments.push(segment);
  }
  return `/${segments.join('/')}`;
}

const segmentCount = (path: string) => path.split('/').length;

const sharedFolderDepth = (a: string, b: string) => {
  const left = folderOf(a).split('/');
  const right = folderOf(b).split('/');
  let depth = 0;
  while (depth < left.length && lower(left[depth] ?? '') === lower(right[depth] ?? '')) depth++;
  return depth;
};

function resolveWiki<T extends LinkableEntry>(
  files: readonly T[],
  target: string,
  sourcePath: string,
): T | undefined {
  const wanted = lower(withoutMarkdownExtension(target.replace(/^\/+/, '')));
  const exact = files.find(
    (file) => lower(withoutMarkdownExtension(file.path.slice(1))) === wanted,
  );
  if (exact) return exact;

  const segments = wanted.split('/').filter(Boolean);
  const name = segments.pop();
  if (!name) return undefined;
  const candidates = files.filter((file) => {
    if (lower(withoutMarkdownExtension(fileNameOf(file.path))) !== name) return false;
    const folders = lower(folderOf(file.path)).split('/').filter(Boolean);
    return segments.every((folder, index) => folders.at(index - segments.length) === folder);
  });
  return candidates.toSorted(
    (a, b) =>
      sharedFolderDepth(b.path, sourcePath) - sharedFolderDepth(a.path, sourcePath) ||
      segmentCount(a.path) - segmentCount(b.path) ||
      a.path.localeCompare(b.path),
  )[0];
}

function resolveMarkdown<T extends LinkableEntry>(
  files: readonly T[],
  target: string,
  sourcePath: string,
): T | undefined {
  const decoded = decode(target.split('#')[0] ?? '');
  if (!decoded) return undefined;
  const path = normalizePath(
    decoded.startsWith('/') ? decoded : `${folderOf(sourcePath)}/${decoded}`,
  );
  if (!path) return undefined;
  const wanted = [lower(path), `${lower(path)}.md`];
  return files.find((file) => wanted.includes(lower(file.path)));
}

export function resolveNoteLink<T extends LinkableEntry>(
  entries: readonly T[],
  link: Pick<NoteLink, 'syntax' | 'target'>,
  sourcePath: string,
): T | undefined {
  const files = entries.filter((entry) => !entry.isFolder);
  if (link.syntax === 'app') {
    const id = APP_NOTE_LINK.exec(link.target)?.[1];
    return files.find((file) => file.id === id);
  }
  return link.syntax === 'wiki'
    ? resolveWiki(files, link.target, sourcePath)
    : resolveMarkdown(files, link.target, sourcePath);
}

function relativePath(from: string, to: string): string {
  const source = folderOf(from).split('/').filter(Boolean);
  const target = to.split('/').filter(Boolean);
  let shared = 0;
  while (shared < source.length && shared < target.length - 1 && source[shared] === target[shared])
    shared++;
  return [...source.slice(shared).map(() => '..'), ...target.slice(shared)].join('/');
}

export function formatNoteLink<T extends LinkableEntry>(
  entries: readonly T[],
  syntax: NoteLinkSyntax,
  target: T,
  sourcePath: string,
): string {
  if (syntax === 'app') return `fumble://note/${target.id ?? ''}`;
  if (isNoteAttachment(target.path)) {
    return syntax === 'markdown'
      ? target.path.split('/').map(encodeURIComponent).join('/')
      : target.path;
  }
  if (syntax === 'markdown') {
    return relativePath(sourcePath, target.path).split('/').map(encodeURIComponent).join('/');
  }
  const name = withoutMarkdownExtension(fileNameOf(target.path));
  const sameName = entries.filter(
    (entry) =>
      !entry.isFolder && lower(withoutMarkdownExtension(fileNameOf(entry.path))) === lower(name),
  );
  return sameName.length === 1 ? name : withoutMarkdownExtension(target.path.slice(1));
}
