import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const LOCALES_DIR = join(__dirname, '..', '..', '..', 'apps', 'web', 'src', 'i18n', 'locales');

type Json = { [key: string]: Json | string };

/** Every value matching `pattern`, as `key: value`. */
function valuesMatching(node: Json, pattern: RegExp, prefix = ''): string[] {
  return Object.entries(node).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value !== 'string') return valuesMatching(value, pattern, path);
    return pattern.test(value) ? [`${path}: ${value}`] : [];
  });
}

/** A straight `'` or `"` — copy uses `’ “ ”`. */
const STRAIGHT_QUOTE = /['"]/;
/**
 * Vietnamese in the old tone placement: a word-final open syllable with the mark on its first vowel
 * (*huỷ*, *xoá*). The app writes the modern one (*hủy*, *xóa*); closed syllables (*hoàn*, *khoảng*)
 * are the same in both and never match.
 */
const OLD_TONE = /(?:o[áàảãạ]|o[éèẻẽẹ]|u[ýỳỷỹỵ])(?!\p{L})/iu;

const straightQuotes = (node: Json) => valuesMatching(node, STRAIGHT_QUOTE);

function hits(locale: string, pattern: RegExp): string[] {
  const dir = join(LOCALES_DIR, locale);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) =>
      valuesMatching(JSON.parse(readFileSync(join(dir, f), 'utf8')) as Json, pattern).map(
        (hit) => `${f.replace(/\.json$/, '')}:${hit}`,
      ),
    );
}

describe('i18n-typography', () => {
  it('finds a straight quote', () => {
    expect(straightQuotes({ a: { b: "isn't" }, c: 'isn’t', d: 'say "hi"' })).toEqual([
      "a.b: isn't",
      'd: say "hi"',
    ]);
  });

  it('finds the old Vietnamese tone placement, word-final only', () => {
    expect(
      valuesMatching(
        { a: 'Huỷ', b: 'sẽ được xoá khỏi', c: 'Hủy', d: 'hoàn tất', e: 'khoảng', f: 'thuý.' },
        OLD_TONE,
      ),
    ).toEqual(['a: Huỷ', 'b: sẽ được xoá khỏi', 'f: thuý.']);
  });

  for (const locale of readdirSync(LOCALES_DIR)) {
    it(`${locale}: no straight quotes in any value`, () => {
      expect(hits(locale, STRAIGHT_QUOTE)).toEqual([]);
    });
  }

  it('vi: the modern tone placement (hủy, xóa, khóa) in every value', () => {
    expect(hits('vi', OLD_TONE)).toEqual([]);
  });
});
