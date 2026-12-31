// ─────────────────────────────────────────────────────────────────────────────
//  BLOOM · personalise everything here
//  • Add your friends' names and their own little notes in `friends`.
//  • Sign the letter with `from` (or share a link with ?from=YourName).
//  • Address it to someone with ?to=TheirName.
// ─────────────────────────────────────────────────────────────────────────────

export const config = {
  previousYear: 2026,
  year: 2027,
  from: '',
  to: '',

  friends: [
    {
      name: '',
      title: 'The one who always says yes',
      note: 'To the friend who turns a boring Tuesday into a story we will still be telling next year.',
    },
    {
      name: '',
      title: 'The one who listens',
      note: 'To the friend who hears the things I never say out loud — and stays anyway.',
    },
    {
      name: '',
      title: 'The one who makes me laugh',
      note: 'To the friend who can make me laugh halfway through my worst sentence.',
    },
    {
      name: '',
      title: 'The one who keeps it real',
      note: 'To the friend who tells me the truth kindly, and never lets me shrink.',
    },
    {
      name: '',
      title: 'The one who always shows up',
      note: 'To the friend who appeared, again and again, without ever being asked twice.',
    },
    {
      name: '',
      title: 'The one far away',
      note: 'To the friend whose distance never once felt like distance.',
    },
  ],

  keepsakes: [
    {
      icon: 'spark',
      kicker: 'The unplanned days',
      title: '“What are you doing later?”',
      note: 'A random message that turned into the best day of the month. No plan. No occasion. Just us.',
    },
    {
      icon: 'moon',
      kicker: 'The midnight talks',
      title: 'When the world got quiet',
      note: 'Somehow the conversations got honest right when the clock stopped mattering.',
    },
    {
      icon: 'laugh',
      kicker: 'The inside jokes',
      title: 'One look. Zero context.',
      note: 'Absolutely no chance of breathing. Still funny. Will remain funny forever.',
    },
    {
      icon: 'road',
      kicker: 'The long way home',
      title: '“Five more minutes.”',
      note: 'It never meant five minutes. And we always took the long way back anyway.',
    },
  ],
};

// Seven chapters, four hand-built worlds. Edit the words freely.
export const chapters = [
  {
    id: 'heart',
    num: '01',
    label: 'The Heart',
    scene: 'heart',
    height: 155,
    kind: 'hero',
    eyebrow: 'The Heart',
    title: 'Some years don’t pass.<br><em>They beat.</em>',
    lead: 'This one beat for every ordinary day that somehow became a memory — and every one of those days had you in it.',
    stat: 'lilies. One heart. A whole year of us.',
    hint: 'Scroll to wander',
  },
  {
    id: 'garden',
    num: '02',
    label: 'The Garden',
    scene: 'garden',
    height: 145,
    kind: 'garden',
    eyebrow: 'The Garden',
    title: 'It was never the big plans.<br>It was <em>this.</em>',
    lead: 'A random message. A long walk. A night that refused to end. Somewhere between nothing and everything, the year quietly bloomed.',
    tags: ['slow evenings', 'second dinners', 'inside jokes', 'the long way home'],
    quote: 'We didn’t know those days were the good old days while we were busy living them.',
  },
  {
    id: 'keepsakes',
    num: '03',
    label: 'The Keepsakes',
    scene: 'garden',
    height: 175,
    kind: 'keepsakes',
    eyebrow: 'The Keepsakes',
    title: 'The year, kept in <em>small things.</em>',
    lead: 'If I could bottle this year, these are the labels I’d write.',
  },
  {
    id: 'blue',
    num: '04',
    label: 'The Blue Flower',
    scene: 'blue',
    height: 155,
    kind: 'blue',
    eyebrow: 'The Blue Flower',
    title: 'And quietly,<br><em>something grew.</em>',
    lead: 'Beneath all the noise of the year, a softer thing was taking root. Patience. Gratitude. The courage to begin again.',
    lead2: 'I didn’t notice it at first. But every laugh, every honest conversation, every person who stayed — you watered it.',
    pillars: [
      ['More patient', 'with the process'],
      ['More present', 'in the ordinary'],
      ['More myself', 'around the right people'],
    ],
    quote: 'The best things rarely arrive loudly. They bloom.',
  },
  {
    id: 'friends',
    num: '05',
    label: 'The Lanterns',
    scene: 'lake',
    height: 195,
    kind: 'friends',
    eyebrow: 'The Lanterns',
    title: 'For the ones who <em>made it mean something.</em>',
    lead: 'A few little lanterns for a few kinds of friends. One of these is probably you.',
    closing: 'If you’re reading this, consider your lantern lit.',
  },
  {
    id: 'fireworks',
    num: '06',
    label: 'Midnight',
    scene: 'lake',
    height: 155,
    kind: 'fireworks',
    eyebrow: 'Midnight',
    title: 'So here’s to <em>you.</em>',
    lead: 'To the late-night laughs and the early-morning plans. To the people who showed up. To everything we survived — and everything still ahead.',
    toasts: [
      ['To more', 'spontaneous plans'],
      ['To friends', 'who feel like home'],
      ['To a year', 'that treats you gently'],
    ],
    hint: 'Tap anywhere to set off a firework',
  },
  {
    id: 'wish',
    num: '07',
    label: 'The Wish',
    scene: 'lake',
    height: 150,
    kind: 'finale',
    eyebrow: 'The Wish',
    title: 'Happy New Year,<br><em>you wonderful people.</em>',
    lead: 'May the next twelve months bring you slow mornings, loud laughs, brave beginnings, and people who feel like home.',
  },
];
