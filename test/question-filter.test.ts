import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initQuestionFilter } from '../src/lib/question-filter';
import { asksInWords, joinWords, surnames } from '../src/lib/questions';

const word = { avatars: 'Avatars', users: 'Users', relationships: 'Relationships', affect: 'Affect' };
const keys = Object.keys(word) as (keyof typeof word)[];

// Two A questions on purpose: a filter by letter would mix them up.
const rows: Record<string, string[]> = {
  avatars: ['avatars affect', 'avatars'],
  users: ['users avatars'],
  relationships: ['relationships users'],
  affect: ['affect relationships'],
};

// Like a browser, a hash change drops focus.
const go = (hash: string) => {
  history.pushState(null, '', hash);
  (document.activeElement as HTMLElement).blur();
};
const $ = (sel: string) => document.querySelector<HTMLElement>(sel)!;
const shown = () => [...document.querySelectorAll('li:not([hidden])')].map((l) => l.getAttribute('data-asks'));

beforeEach(() => {
  history.replaceState(null, '', '/');
  Element.prototype.scrollIntoView = vi.fn();
  document.body.innerHTML = `
    ${keys.map((k) => `<a href="#${k}" data-hero-word="${k}">${word[k]}</a>`).join('')}
    <section id="research" data-filter-root>
      <h2 data-filter-title>Ongoing projects</h2>
      <p data-filter-question hidden></p>
      <p data-filter-status>5 projects.</p>
      <button data-filter-all hidden>Show all 5 projects</button>
      <div data-filter-bar hidden>
        <button data-question="" aria-pressed="true">All</button>
        ${keys.map((k) => `<button data-question="${k}" aria-pressed="false">${word[k]}</button>`).join('')}
      </div>
      <div data-groups>
        ${keys.map((k) => `<section data-group="${k}"><p data-group-question>${k}?</p>
          <ul>${rows[k].map((a) => `<li data-asks="${a}"></li>`).join('')}</ul></section>`).join('')}
      </div>
    </section>`;
  initQuestionFilter(go);
});

describe('initQuestionFilter', () => {
  it('reveals the bar and leaves every project showing', () => {
    expect($('[data-filter-bar]').hidden).toBe(false);
    expect(shown()).toHaveLength(5);
  });

  it('keeps Avatars and Affect apart, own group first', () => {
    $('[data-question="affect"]').click();
    expect(shown()).toEqual(['affect relationships', 'avatars affect']);
    expect($('[data-filter-status]').textContent).toBe('Showing the 2 of 5 projects that ask about Affect.');
    expect($('[data-filter-title]').textContent).toBe('Affect');
    expect($('[data-filter-question]').textContent).toBe('affect?');
    expect(document.activeElement).toBe($('[data-question="affect"]'));
    expect($('[data-group="users"]').hidden).toBe(true);
    $('[data-question="avatars"]').click();
    expect(shown()).toEqual(['avatars affect', 'avatars', 'users avatars']);
  });

  it('a hero word filters and moves focus to its button', () => {
    $('[data-hero-word="users"]').click();
    expect(shown()).toEqual(['users avatars', 'relationships users']);
    expect(document.activeElement).toBe($('[data-question="users"]'));
    expect($('[data-question="users"]').getAttribute('aria-pressed')).toBe('true');
    expect($('[data-question=""]').getAttribute('aria-pressed')).toBe('false');
  });

  it('"Show all" restores the first state and does not drop focus', () => {
    $('[data-question="affect"]').click();
    $('[data-filter-all]').click();
    expect(shown()).toEqual(keys.flatMap((k) => rows[k]));
    expect($('[data-filter-status]').textContent).toBe('5 projects.');
    expect($('[data-filter-title]').textContent).toBe('Ongoing projects');
    expect($('[data-filter-all]').hidden).toBe(true);
    expect(document.activeElement).toBe($('[data-question=""]'));
  });
});

describe('address', () => {
  it('each choice is one history entry, and going back shows that entry', () => {
    const before = history.length;
    $('[data-hero-word="users"]').click();
    $('[data-question="users"]').click();
    expect(location.hash).toBe('#users');
    expect(history.length).toBe(before + 1);
    history.replaceState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(shown()).toHaveLength(5);
  });

  it('opens filtered from a link, and ignores other hashes', () => {
    const reopen = (hash: string) => {
      history.replaceState(null, '', `/${hash}`);
      delete $('[data-filter-root]').dataset.wired;
      initQuestionFilter(go);
    };
    reopen('#publications');
    expect(shown()).toHaveLength(5);
    reopen('#affect');
    expect(shown()).toHaveLength(2);
  });
});

describe('row and byline text', () => {
  it('joins words with a serial comma', () => {
    expect(joinWords(['a'])).toBe('a');
    expect(joinWords(['a', 'b'])).toBe('a and b');
    expect(joinWords(['a', 'b', 'c'])).toBe('a, b, and c');
  });
  it('names every question in full', () => {
    expect(asksInWords({ main: 'avatars', also: [] }, word)).toBe('Avatars');
    expect(asksInWords({ main: 'avatars', also: ['users', 'affect'] }, word)).toBe('Avatars, also Users and Affect');
  });
  it('keeps compound surnames', () => {
    expect(surnames(['Leith, A. P.', 'Van Der Berg, B.'])).toBe('Leith and Van Der Berg');
  });
});
