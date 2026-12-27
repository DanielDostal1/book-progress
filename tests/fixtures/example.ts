import { blank, shift, type Session } from '../../src/reading.ts';

export function example(today: string) {
  const books = ([
    ['East of Eden', 'John Steinbeck', 601],
    ['The Overstory', 'Richard Powers', 512],
    ['The Goldfinch', 'Donna Tartt', 784],
    ['Dune', 'Frank Herbert', 688],
    ['Wolf Hall', 'Hilary Mantel', 672],
    ['Middlemarch', 'George Eliot', 864]
  ] as const).map(([title, author, total], i) => ({ id: `book${i}`, title, author, total, initial: 0, density: 250 }));
  const sessions: Session[] = [];
  let seed = 576;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 168; i > 0; i--) {
    if (i === 8 || (i > 8 && random() < 0.22 + 0.15 * Math.cos(i / 11))) continue;
    const minutes = i <= 7 ? [0, 22, 38, 15, 29, 8, 24, 19][i] : 5 + Math.floor(random() * 32);
    const index = i <= 7 ? 0 : Math.ceil((i - 8) / 32);
    sessions.push({
      id: `s${i}`, book: books[index].id, date: shift(today, -i),
      seconds: minutes * 60, count: Math.round(minutes * (0.7 + random() * 0.4))
    });
  }
  return { ...blank(), books, sessions, sample: true, selected: books[0].id };
}
