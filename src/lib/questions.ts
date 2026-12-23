import type { CollectionEntry } from 'astro:content';

export type QuestionKey = 'avatars' | 'users' | 'relationships' | 'affect';
export type Project = CollectionEntry<'ongoing-projects'>['data']['entries'][number];

/** Every question a project asks, main one first. */
export const asks = (p: Pick<Project, 'main' | 'also'>): QuestionKey[] => [p.main, ...p.also];

/** "A", "A and B", "A, B, and C". */
export function joinWords(words: string[]): string {
  if (words.length < 3) return words.join(' and ');
  return `${words.slice(0, -1).join(', ')}, and ${words[words.length - 1]}`;
}

/** "Avatars" or "Avatars, also Users and Affect": the words beside a row's letter code. */
export function asksInWords(p: Pick<Project, 'main' | 'also'>, word: Record<QuestionKey, string>): string {
  const also = joinWords(p.also.map((k) => word[k]));
  return also ? `${word[p.main]}, also ${also}` : word[p.main];
}

/** ["Leith, A. P.", "Lim, C."] becomes "Leith and Lim". */
export const surnames = (authors: string[]): string => joinWords(authors.map((a) => a.split(',')[0].trim()));
