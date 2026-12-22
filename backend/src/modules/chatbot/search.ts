import type { Sach } from '../../../../shared/types/library';
import { normalize, type Filters } from './intent';

function words(text: string): Set<string> {
  return new Set(text.split(' ').filter(Boolean));
}

function includesPhrase(text: string, phrase: string): boolean {
  return ` ${text} `.includes(` ${phrase} `);
}

// Each variant is a complete query: AND within a variant, OR between variants.
// Explicit filters always apply, including when an alternative matches.
export function searchBooks(books: Sach[], filters: Filters): Sach[] {
  const primary = normalize(filters.terms);
  const variants = [...new Set([primary, ...filters.alternatives.map(normalize)])]
    .filter((term) => /[a-z0-9]/.test(term))
    .map((term) => ({ term, tokens: [...words(term)] }));
  if (filters.terms && !variants.length) return [];
  return books.flatMap((book) => {
    if (filters.major && normalize(book.MaNganh ?? '') !== normalize(filters.major)) return [];
    if (filters.language && book.NgonNgu !== filters.language) return [];
    if (filters.available !== null && (book.TinhTrang === 'Có sẵn') !== filters.available) return [];
    if (filters.author && !normalize(book.TacGiaList.join(' ')).includes(normalize(filters.author))) return [];
    if (filters.category && !normalize(book.TenTheLoai).includes(normalize(filters.category))) return [];

    const id = normalize(book.MaSach);
    const title = normalize(book.TenSach);
    const subject = normalize(book.ChuDe ?? '');
    const titleWords = words(title);
    const haystack = words(normalize([
      book.MaSach, book.TenSach, book.TenTheLoai, book.TenNganh,
      book.MoTa, book.ChuDe, ...book.TacGiaList,
    ].join(' ')));
    let best = variants.length ? -1 : 0;
    for (const { term, tokens } of variants) {
      if (!tokens.every((token) => haystack.has(token))) continue;
      // Primary matches always precede expanded matches. Prefer IDs/titles over metadata.
      const fieldScore = id === term ? 100 : title === term ? 90
        : includesPhrase(title, term) ? 80 : tokens.every((token) => titleWords.has(token)) ? 70
          : includesPhrase(subject, term) ? 50 : 20;
      best = Math.max(best, (term === primary ? 1000 : 0) + fieldScore);
    }
    return best < 0 ? [] : [{ book, score: best }];
  }).sort((a, b) => b.score - a.score || a.book.MaSach.localeCompare(b.book.MaSach))
    .map(({ book }) => book);
}
