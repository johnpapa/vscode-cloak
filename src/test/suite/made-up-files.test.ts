import * as assert from 'assert';
import { getHiddenEnvParts } from '../../env-text';
import { getHiddenParts, IHiddenPart } from '../../hidden-text';
import { show } from './lib/show';
import { IMadeUpFile, makeFile } from './lib/made-up-files';

const count = 20000;
const keys = /password|token|secret|key/i;

/** Fails when any part of a secret shows. Hiding too much is fine here. */
function check(seed: number, { format, text, secret }: IMadeUpFile, parts: IHiddenPart[]) {
  const shown = show(text, parts);
  const starts: number[] = [0];
  for (const { 0: end, index } of text.matchAll(/\r\n|\n/g)) {
    starts.push(index + end.length);
  }
  const hidden = new Set<number>();
  parts.forEach(({ line, start, end }) => {
    for (let i = start; i < end; i++) {
      hidden.add(starts[line] + i);
    }
  });
  const showing = [...text].filter((c, i) => secret[i] && /\S/.test(c) && !hidden.has(i));
  // Quotes and brackets on a line of their own say nothing
  const isSecretShown = showing.some((character) => /[^"'`{}[\](),;]/.test(character));
  assert.ok(
    !isSecretShown,
    `${format}, seed ${seed}, shows part of a secret:\n${text}\n\n${shown}`,
  );
}

suite('Thousands of made-up files', () => {
  test('no secret shows when only matching names are hidden', () => {
    for (let seed = 0; seed < count; seed++) {
      const file = makeFile(seed);
      check(seed, file, getHiddenParts(file.text.split(/\r?\n/), { keys, hideComments: true }));
    }
  });

  test('no secret shows when every value is hidden', () => {
    for (let seed = 0; seed < count; seed++) {
      const file = makeFile(seed);
      check(seed, file, getHiddenParts(file.text.split(/\r?\n/), { hideComments: true }));
    }
  });

  test('no secret shows in a .env file', () => {
    for (let seed = 0; seed < count; seed++) {
      const file = makeFile(seed);
      if (file.format === 'INI' || file.format === 'shell') {
        check(seed, file, getHiddenEnvParts(file.text.split(/\r?\n/), true));
      }
    }
  });
});
