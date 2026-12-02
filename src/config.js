/** Shared constants for the arena, stats, and the flat Tankle palette. */

export const WORLD_W = 12000;
export const WORLD_H = 12000;
export const MAX_LEVEL = 45;
export const STAT_CAP = 7;
export const STEP = 1 / 60;
export const HUMAN_PROTECT = 10;
export const BOT_PROTECT = 1.6;
/** Bots fill the field and step aside as humans join. Solo is 1 human + this many bots. */
export const BOT_FILL = 15;
export const ROOM_CAP = 12;
export const NEST_R = 1700;

export const STATS = [
  { name: 'Health Regen', short: 'Regen' },
  { name: 'Max Health', short: 'Health' },
  { name: 'Body Damage', short: 'Body' },
  { name: 'Bullet Speed', short: 'B.Speed' },
  { name: 'Bullet Penetration', short: 'Pen' },
  { name: 'Bullet Damage', short: 'B.Dmg' },
  { name: 'Reload', short: 'Reload' },
  { name: 'Movement Speed', short: 'Move' },
];

/** Tank body colors. Teams use index 1 (red) and 0 (blue). */
export const COLORS = [
  '#3c7fbe',
  '#d15a49',
  '#5f9444',
  '#e2a63a',
  '#6d548f',
  '#3d8f8a',
  '#d06a3a',
  '#c45d78',
];

export const TEAM_RED = 0;
export const TEAM_BLUE = 1;

export const PAL = {
  paper: '#efe6d4',
  paperDeep: '#e3d7c2',
  grid: '#d5cbb8',
  gridBold: '#c9bea8',
  ink: '#2a241e',
  inkSoft: '#5c5348',
  panel: '#f7f1e6',
  hp: '#d4534a',
  hpTrack: '#3a332c',
  xp: '#e2a63a',
  bounty: '#c9842a',
  nest: '#5f9444',
};

export const SHAPES = {
  square: { sides: 4, r: 24, hp: 13, xp: 16, body: 8, hard: 6, spin: 0.35 },
  triangle: { sides: 3, r: 28, hp: 28, xp: 36, body: 14, hard: 10, spin: 0.45 },
  pentagon: { sides: 5, r: 42, hp: 84, xp: 150, body: 22, hard: 16, spin: 0.22 },
  alpha: { sides: 5, r: 74, hp: 460, xp: 900, body: 32, hard: 26, spin: 0.14 },
  crag: { sides: 8, r: 132, hp: 3200, xp: 5000, body: 46, hard: 36, spin: 0.07 },
};

export const SHAPE_COLOR = {
  square: '#e2b043',
  triangle: '#d4783a',
  pentagon: '#6b9a46',
  alpha: '#c45d68',
  crag: '#6d548f',
};

export const BOT_NAMES = [
  'Marrow', 'Kettle', 'Plover', 'Cinder', 'Quarry', 'Wicket', 'Soot', 'Dune',
  'Moss', 'Cobble', 'Farrow', 'Tinder', 'Silt', 'Harrier', 'Brack', 'Lumen',
  'Gorse', 'Pewter', 'Rook', 'Mallow', 'Cedar', 'Bram', 'Yarrow', 'Cricket',
  'Nettle', 'Pippin', 'Oslo', 'Pew',
];
