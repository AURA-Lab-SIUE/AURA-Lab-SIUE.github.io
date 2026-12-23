/**
 * The site menu, in one place. `main` is always visible on wide screens; `more`
 * sits behind "More". Narrow screens list both behind "Menu". `key` matches the
 * `current` prop each page passes.
 */
export interface NavItem { href: string; label: string; key: string }

export const main: NavItem[] = [
  { href: '/', label: 'Home', key: 'home' },
  { href: '/research/', label: 'Research', key: 'research' },
  { href: '/people/', label: 'People', key: 'people' },
  { href: '/publications/', label: 'Publications', key: 'publications' },
  { href: '/software/', label: 'Software', key: 'software' },
  { href: '/join/', label: 'Join', key: 'join' },
];

export const more: NavItem[] = [
  { href: '/framework/', label: 'Framework', key: 'framework' },
  { href: '/students/', label: 'New Students', key: 'students' },
  { href: '/news/', label: 'News', key: 'news' },
  { href: '/tools/', label: 'Tools', key: 'tools' },
  { href: '/collaborate/', label: 'Collaborate', key: 'collaborate' },
];
