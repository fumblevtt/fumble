import DOMPurify from 'dompurify';
import { Marked, type TokenizerAndRendererExtension, type Tokens } from 'marked';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const wikilink: TokenizerAndRendererExtension = {
  name: 'wikilink',
  level: 'inline',
  start: (src) => src.match(/!?\[\[/)?.index,
  tokenizer(src) {
    const match = /^!?\[\[([^[\]|\n]+?)(?:\|([^[\]\n]+?))?\]\]/.exec(src);
    if (!match) return undefined;
    const [raw, target, alias] = match;
    return {
      type: 'wikilink',
      raw,
      embed: raw.startsWith('!'),
      target: target.trim(),
      text: (alias ?? target).trim(),
    };
  },
  renderer(token) {
    const { target, text, embed } = token as Tokens.Generic & {
      target: string;
      text: string;
      embed: boolean;
    };
    const note = target.split('#')[0];
    const embedAttribute = embed ? ` data-embed="${escapeHtml(note)}"` : '';
    return `<a href="#" class="internal-link" data-wikilink="${escapeHtml(note)}"${embedAttribute}>${escapeHtml(text)}</a>`;
  },
};

const highlight: TokenizerAndRendererExtension = {
  name: 'highlight',
  level: 'inline',
  start: (src) => src.indexOf('=='),
  tokenizer(src) {
    const match = /^==(?=\S)([^\n]*?\S)==/.exec(src);
    if (!match) return undefined;
    return {
      type: 'highlight',
      raw: match[0],
      text: match[1],
      tokens: this.lexer.inlineTokens(match[1]),
    };
  },
  renderer(token) {
    return `<mark>${this.parser.parseInline(token.tokens ?? [])}</mark>`;
  },
};

const marked = new Marked({
  gfm: true,
  breaks: true,
  // As in Obsidian's default (non-strict) mode.
  extensions: [wikilink, highlight],
});

// Links to other sites open in a new tab and do not get access to this one.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName !== 'A') return;
  const href = node.getAttribute('href') ?? '';
  if (href && !href.startsWith('#')) {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

const CALLOUT_COLORS: Record<string, string> = {
  note: 'blue',
  info: 'blue',
  todo: 'blue',
  abstract: 'teal',
  summary: 'teal',
  tldr: 'teal',
  tip: 'teal',
  hint: 'teal',
  important: 'teal',
  success: 'green',
  check: 'green',
  done: 'green',
  question: 'yellow',
  help: 'yellow',
  faq: 'yellow',
  warning: 'orange',
  caution: 'orange',
  attention: 'orange',
  failure: 'red',
  fail: 'red',
  missing: 'red',
  danger: 'red',
  error: 'red',
  bug: 'red',
  example: 'purple',
  quote: 'gray',
  cite: 'gray',
};

const CALLOUT_MARKER = /^\s*\[!([\w-]+)\]([+-]?)[ \t]*/;

function renderCallouts(root: DocumentFragment) {
  for (const quote of root.querySelectorAll('blockquote')) {
    const paragraph = quote.firstElementChild;
    const first = paragraph?.tagName === 'P' ? paragraph.firstChild : null;
    const match =
      first?.nodeType === Node.TEXT_NODE ? CALLOUT_MARKER.exec(first.textContent ?? '') : null;
    if (!paragraph || !first || !match) continue;

    const type = match[1].toLowerCase();
    first.textContent = (first.textContent ?? '').slice(match[0].length);

    const title = document.createElement('div');
    title.className = 'callout-title';
    while (paragraph.firstChild && paragraph.firstChild.nodeName !== 'BR') {
      title.append(paragraph.firstChild);
    }
    paragraph.firstChild?.remove();
    if (!title.textContent?.trim()) {
      title.textContent = type.charAt(0).toUpperCase() + type.slice(1);
    }
    if (!paragraph.hasChildNodes()) paragraph.remove();

    const content = document.createElement('div');
    content.className = 'callout-content';
    content.append(...quote.childNodes);

    const callout = document.createElement('div');
    callout.className = 'callout';
    callout.dataset.callout = type;
    callout.dataset.calloutColor = CALLOUT_COLORS[type] ?? 'blue';
    callout.append(title);
    if (content.textContent?.trim() || content.querySelector('img, table, hr')) {
      callout.append(content);
    }
    quote.replaceWith(callout);
  }
}

function resolveLinks(root: DocumentFragment, exists: (target: string) => boolean) {
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a[data-wikilink]')) {
    if (!exists(link.dataset.wikilink ?? '')) link.classList.add('is-unresolved');
  }
}

export type EmbedResolver = (syntax: 'wiki' | 'markdown', target: string) => string | null;

function resolveEmbeds(root: DocumentFragment, resolve: EmbedResolver) {
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a[data-embed]')) {
    const src = resolve('wiki', link.dataset.embed ?? '');
    if (!src) continue;
    const image = document.createElement('img');
    image.src = src;
    image.alt = link.textContent ?? '';
    link.replaceWith(image);
  }
  for (const image of root.querySelectorAll<HTMLImageElement>('img')) {
    const target = image.getAttribute('src') ?? '';
    if (!target || /^[a-z][a-z\d+.-]*:/i.test(target) || target.startsWith('/api/')) continue;
    const src = resolve('markdown', target);
    if (src) image.src = src;
  }
}

export function renderMarkdown(
  markdown: string,
  options: { linkExists?: (target: string) => boolean; resolveEmbed?: EmbedResolver } = {},
): string {
  const html = marked.parse(markdown, { async: false });
  const fragment = DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true });
  renderCallouts(fragment);
  if (options.resolveEmbed) resolveEmbeds(fragment, options.resolveEmbed);
  if (options.linkExists) resolveLinks(fragment, options.linkExists);

  const container = document.createElement('div');
  container.append(fragment);
  return container.innerHTML;
}
