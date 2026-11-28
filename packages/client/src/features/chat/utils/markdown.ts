import DOMPurify from 'dompurify';
import { Marked, type TokenizerAndRendererExtension, type Tokens } from 'marked';

const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const mention: TokenizerAndRendererExtension = {
  name: 'mention',
  level: 'inline',
  start: (src) => src.indexOf('@['),
  tokenizer(src) {
    const match = /^@\[([^\]\n]+)\]/.exec(src);
    if (!match?.[1]) return undefined;
    return { type: 'mention', raw: match[0], name: match[1].trim() };
  },
  renderer(token) {
    return `<span class="mention">@${escapeHtml((token as Tokens.Generic & { name: string }).name)}</span>`;
  },
};

const marked = new Marked({
  gfm: true,
  breaks: true,
  extensions: [mention],
  renderer: {
    link({ href, tokens }) {
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${this.parser.parseInline(tokens)}</a>`;
    },
  },
});

// No images or headings: a chat line must not load other sites or shout across the panel.
const ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'em',
  'del',
  'code',
  'pre',
  'a',
  'ul',
  'ol',
  'li',
  'blockquote',
  'span',
];

export const renderChatMarkdown = (text: string) =>
  DOMPurify.sanitize(marked.parse(text, { async: false }), {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ['href', 'target', 'rel', 'class'],
  });

export const mentions = (text: string, name: string) =>
  text.toLowerCase().includes(`@[${name.toLowerCase()}]`);
