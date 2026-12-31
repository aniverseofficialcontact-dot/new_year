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
//    lake      = 134 → 300     (166 s)
//    fireworks = su > 0.40     → 134 + 0.40 × 166 = 200.4 s
//    finale    = su > 0.82     → 134 + 0.82 × 166 = 270.1 s
//
//  Each world is a chain of camera beats keyed to its local progress `u`
//  (see the track() tables in src/scenes/*.js):
//    heart  (0–38)    far orbit → fast push → low close pass → high pull-back
//                     → sweeping arc → rush into the core
//    garden (32–90)   low glide → speed-up dash → crane up → aerial arc
//                     → descent into the blooms → crane back out
//    blue   (84–140)  wide over water → fast orbit → macro push → dive
//                     → long underwater pass among fish and blooming pads
//                     → break the surface → wide reveal
//    lake   (134–300) low skim among lanterns → drift & rise → crane up as
//                     the first rockets climb → high fireworks arc → grand
//                     wide hold for the wish
// ─────────────────────────────────────────────────────────────────────────────

export const film = {
  title: 'Bloom',
  previousYear: 2026,
  year: 2027,
  duration: 300,

  worlds: [
    { name: 'heart', start: 0, end: 38, fadeIn: 0, fadeOut: 6 },
    { name: 'garden', start: 32, end: 90, fadeIn: 6, fadeOut: 6 },
    { name: 'blue', start: 84, end: 140, fadeIn: 6, fadeOut: 6 },
    { name: 'lake', start: 134, end: 300, fadeIn: 6, fadeOut: 0 },
  ],

  acts: [
    { at: 0, id: 'heart', audio: 0 },
    { at: 32, id: 'garden', audio: 1 },
    { at: 60, id: 'meadow', audio: 2 },
    { at: 84, id: 'blue', audio: 3 },
    { at: 134, id: 'lake', audio: 4 },
    { at: 200.4, id: 'midnight', audio: 5 },
    { at: 270.1, id: 'wish', audio: 6 },
  ],

  cues: [
    {
      at: 5.0,
      until: 13.5,
      pos: 'left',
      size: 'xl',
      tone: 'rose',
      html: '<span class="ln">Some years don’t pass.</span><span class="ln" style="--d:1100ms"><em>They beat.</em></span>',
    },
    {
      at: 19.5,
      until: 28.5,
      pos: 'lowleft',
      size: 'lg',
      tone: 'cream',
      html: '<span class="ln">It was never the big plans.</span><span class="ln" style="--d:1500ms"><em>It was this.</em></span>',
    },
    {
      at: 40.5,
      until: 50.5,
      pos: 'left',
      size: 'lg',
      tone: 'cream',
      html: '<span class="ln">We didn’t know those were the good old days.</span><span class="ln" style="--d:1100ms"><em>We were too busy living them.</em></span>',
    },
    {
      at: 62.0,
      until: 72.5,
      pos: 'low',
      size: 'md',
      tone: 'mint',
      html: '<span class="ln">Somewhere in between,</span><span class="ln" style="--d:800ms"><em>the year quietly bloomed.</em></span>',
    },
    {
      at: 93.5,
      until: 103.5,
      pos: 'right',
      size: 'xl',
      tone: 'blue',
      html: '<span class="ln">And quietly,</span><span class="ln" style="--d:900ms"><em>something grew.</em></span>',
    },
    {
      at: 104.5,
      until: 111.5,
      pos: 'cap-right',
      size: 'cap',
      tone: 'blue',
      html: '<span class="ln">Patience <i>·</i> gratitude <i>·</i> the courage to begin again</span>',
    },
    {
      at: 141.0,
      until: 151.0,
      pos: 'low',
      size: 'lg',
      tone: 'gold',
      html: '<span class="ln">For the ones who made it mean something.</span>',
    },
    {
      at: 155.0,
      until: 164.0,
      pos: 'low',
      size: 'md',
      tone: 'cream',
      html: '<span class="ln"><em>Consider your lantern lit.</em></span>',
    },
    {
      at: 198.5,
      until: 211.0,
      pos: 'sky',
      size: 'xl',
      tone: 'amber',
      html: '<span class="ln">So here’s to</span><span class="ln" style="--d:650ms"><em>you.</em></span>',
    },
    {
      at: 217.0,
      until: 230.0,
      pos: 'highleft',
      size: 'md',
      tone: 'gold',
      html: '<span class="ln">To the late-night laughs, the early-morning plans,</span><span class="ln" style="--d:700ms">and everyone who showed up.</span>',
    },
    {
      at: 276.0,
      until: 290.5,
      pos: 'highleft',
      size: 'md',
      tone: 'gold',
      html: '<span class="ln">May the next twelve months</span><span class="ln" style="--d:600ms">bring you slow mornings,</span><span class="ln" style="--d:1200ms">loud laughs, brave beginnings,</span><span class="ln" style="--d:1900ms"><em>and people who feel like home.</em></span>',
    },
  ],
};
