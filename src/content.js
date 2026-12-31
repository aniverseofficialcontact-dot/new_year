// ─────────────────────────────────────────────────────────────────────────────
//  BLOOM · the film's script
//
//  The whole film is driven from this file. Times are in seconds from the first
//  frame; the film runs for `duration` seconds and then holds on the finale.
//
//  worlds — which WebGL world is on screen. Its local progress `u` (0 → 1) runs
//           from `start` to `end` and drives the camera inside the scene, so a
//           longer range means a slower, more unhurried camera move. `fadeIn`
//           and `fadeOut` are the lengths of the dissolve with its neighbours.
//  acts   — when the music changes chord, and which tint the no-WebGL fallback
//           uses for its static sky.
//  cues   — the sparse lines of text that drift through the film. `pos` places
//           them in the frame, `size` sets their scale and `tone` their colour
//           (see style.css). Inside a cue, each `.ln` is one line; a larger
//           `--d` delays it so the lines arrive one after another.
//
//  The lake's own beats line up with the acts below:
//    lake      = 170.5 → 300   (129.5 s)
//    fireworks = su > 0.33     → 170.5 + 0.33 × 129.5 = 213.2 s
//    finale    = su > 0.80     → 170.5 + 0.80 × 129.5 = 274.1 s
// ─────────────────────────────────────────────────────────────────────────────

export const film = {
  title: 'Bloom',
  previousYear: 2026,
  year: 2027,
  duration: 300,

  worlds: [
    { name: 'heart', start: 0, end: 55, fadeIn: 0, fadeOut: 5.5 },
    { name: 'garden', start: 50, end: 125, fadeIn: 5.5, fadeOut: 5.5 },
    { name: 'blue', start: 120, end: 176, fadeIn: 5.5, fadeOut: 5.5 },
    { name: 'lake', start: 170.5, end: 300, fadeIn: 5.5, fadeOut: 0 },
  ],

  acts: [
    { at: 0, id: 'heart', audio: 0 },
    { at: 50, id: 'garden', audio: 1 },
    { at: 83.5, id: 'meadow', audio: 2 },
    { at: 120, id: 'blue', audio: 3 },
    { at: 170.5, id: 'lake', audio: 4 },
    { at: 213.2, id: 'midnight', audio: 5 },
    { at: 274.1, id: 'wish', audio: 6 },
  ],

  cues: [
    {
      at: 6.0,
      until: 15.2,
      pos: 'left',
      size: 'xl',
      tone: 'rose',
      html: '<span class="ln">Some years don’t pass.</span><span class="ln" style="--d:1100ms"><em>They beat.</em></span>',
    },
    {
      at: 31.0,
      until: 41.0,
      pos: 'lowleft',
      size: 'lg',
      tone: 'cream',
      html: '<span class="ln">It was never the big plans.</span><span class="ln" style="--d:1500ms"><em>It was this.</em></span>',
    },
    {
      at: 58.0,
      until: 68.0,
      pos: 'left',
      size: 'lg',
      tone: 'cream',
      html: '<span class="ln">We didn’t know those were the good old days.</span><span class="ln" style="--d:1100ms"><em>We were too busy living them.</em></span>',
    },
    {
      at: 84.0,
      until: 94.5,
      pos: 'low',
      size: 'md',
      tone: 'mint',
      html: '<span class="ln">Somewhere in between,</span><span class="ln" style="--d:800ms"><em>the year quietly bloomed.</em></span>',
    },
    {
      at: 130.0,
      until: 140.0,
      pos: 'right',
      size: 'xl',
      tone: 'blue',
      html: '<span class="ln">And quietly,</span><span class="ln" style="--d:900ms"><em>something grew.</em></span>',
    },
    {
      at: 146.5,
      until: 153.5,
      pos: 'cap-right',
      size: 'cap',
      tone: 'blue',
      html: '<span class="ln">Patience <i>·</i> gratitude <i>·</i> the courage to begin again</span>',
    },
    {
      at: 181.0,
      until: 191.0,
      pos: 'low',
      size: 'lg',
      tone: 'gold',
      html: '<span class="ln">For the ones who made it mean something.</span>',
    },
    {
      at: 198.0,
      until: 206.5,
      pos: 'low',
      size: 'md',
      tone: 'cream',
      html: '<span class="ln"><em>Consider your lantern lit.</em></span>',
    },
    {
      at: 220.0,
      until: 232.0,
      pos: 'sky',
      size: 'xl',
      tone: 'amber',
      html: '<span class="ln">So here’s to</span><span class="ln" style="--d:650ms"><em>you.</em></span>',
    },
    {
      at: 242.0,
      until: 254.0,
      pos: 'highleft',
      size: 'md',
      tone: 'gold',
      html: '<span class="ln">To the late-night laughs, the early-morning plans,</span><span class="ln" style="--d:700ms">and everyone who showed up.</span>',
    },
    {
      at: 281.0,
      until: 294.0,
      pos: 'highleft',
      size: 'md',
      tone: 'gold',
      html: '<span class="ln">May the next twelve months</span><span class="ln" style="--d:600ms">bring you slow mornings,</span><span class="ln" style="--d:1200ms">loud laughs, brave beginnings,</span><span class="ln" style="--d:1900ms"><em>and people who feel like home.</em></span>',
    },
  ],
};
