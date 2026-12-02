export type Member = { id: string; name: string; detail: string; online: boolean };
export type Suggestion = {
  key: string;
  label: string;
  detail: string;
  dim: boolean;
  from: number;
  insert: string;
};

export const COMMANDS = [
  { name: 'w', insert: '/w ' },
  { name: 'me', insert: '/me ' },
  { name: 'r', insert: '/r ' },
  { name: 'roll', insert: '/roll ' },
  { name: 'help', insert: '/help' },
] as const;

// The first name may start bare after the space; later ones need a bracket, or the message would match.
const WHISPER_NAME = /^\/w(?:hisper)?(?:\s+([^\s[\]]*)|(?:\s*\[[^\]\n]*\])*\s*(\[[^\]\n]*))$/i;
// Without a bracket a mention ends at a space; with one, names may contain spaces.
const MENTION = /(?:^|\s)@(\[[^\]\n]*|[^\s[\]@]*)$/;

/** What to offer for the text before the caret. */
export function suggest(
  before: string,
  members: Member[],
  describe: (command: string) => string,
): Suggestion[] {
  const command = /^\/(\w*)$/.exec(before);
  if (command) {
    const typed = (command[1] ?? '').toLowerCase();
    // A complete command is not offered again, so Enter sends it.
    return COMMANDS.filter(
      (candidate) => candidate.name.startsWith(typed) && candidate.insert !== before,
    ).map((candidate) => ({
      key: candidate.name,
      label: `/${candidate.name}`,
      detail: describe(candidate.name),
      dim: false,
      from: 0,
      insert: candidate.insert,
    }));
  }
  const whisper = WHISPER_NAME.exec(before);
  const mention = whisper ? null : MENTION.exec(before);
  const typed = whisper ? (whisper[1] ?? whisper[2]) : mention?.[1];
  if (typed === undefined) return [];
  const query = typed.replace(/^\[/, '').toLowerCase();
  const prefix = whisper ? '[' : '@[';
  const from = before.length - typed.length - (whisper ? 0 : 1);
  return members
    .filter((member) => !/[\]\n]/.test(member.name) && member.name.toLowerCase().includes(query))
    .toSorted((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))
    .map((member) => ({
      key: member.id,
      label: member.name,
      detail: member.detail,
      dim: !member.online,
      from,
      insert: `${prefix}${member.name}] `,
    }));
}

export const accept = (text: string, caret: number, suggestion: Suggestion) => ({
  text: text.slice(0, suggestion.from) + suggestion.insert + text.slice(caret),
  caret: suggestion.from + suggestion.insert.length,
});
