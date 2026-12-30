import { IHiddenPart } from '../../../hidden-text';

/** The text as it looks on screen: `*` is a hidden character. */
export function show(text: string, parts: IHiddenPart[]) {
  const lines = text.split(/\r?\n/);
  parts.forEach(({ line, start, end }) => {
    lines[line] = lines[line].slice(0, start) + '*'.repeat(end - start) + lines[line].slice(end);
  });
  return lines.join('\n');
}
