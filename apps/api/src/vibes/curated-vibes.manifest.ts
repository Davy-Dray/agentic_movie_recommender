export interface CuratedVibeMovieSeed {
  tmdbId: number;
  reason: string;
}

export interface CuratedVibeSeed {
  slug: string;
  title: string;
  description: string;
  prompt: string;
  movies: readonly CuratedVibeMovieSeed[];
}

/**
 * Versioned editorial manifest of 8 curated vibe collections (8 to 10 real TMDB films each).
 * Seeded idempotently into `curated_vibes` and `curated_vibe_movies` by `seed-vibes.cli.ts`.
 */
export const CURATED_VIBES_MANIFEST: readonly CuratedVibeSeed[] = [
  {
    slug: "rainy-night-neo-noir-tokyo",
    title: "Rainy Night Neo Noir in Tokyo",
    description:
      "Neon reflections, quiet hotel lobbies, and hypnotic late night cinema drenched in rain and urban solitude.",
    prompt: "Rainy night neo noir in Tokyo",
    movies: [
      {
        tmdbId: 153,
        reason:
          "Sleepless hotel bars and rain blurred Tokyo glass capture quiet alienation better than almost anything.",
      },
      {
        tmdbId: 335984,
        reason:
          "Towering neon holograms, soaked streets, and patient detective work deliver peak rain slicked neo noir.",
      },
      {
        tmdbId: 78,
        reason:
          "Endless acid rain, glowing billboards, and melancholic synth scores defined the nocturnal cyberpunk mood.",
      },
      {
        tmdbId: 11104,
        reason:
          "Midnight neon convenience stores and aching longing turn crowded East Asian nights into pure poetry.",
      },
      {
        tmdbId: 11220,
        reason:
          "Wide angle subway tunnels and glowing rain streets pulse with feverish late night noir energy.",
      },
      {
        tmdbId: 64690,
        reason:
          "Synth drenched night drives, spare dialogue, and sudden bursts of tension nail cool modern noir.",
      },
      {
        tmdbId: 149,
        reason:
          "Red motorcycle tail lights streaking through Neo Tokyo make this essential nocturnal animation.",
      },
      {
        tmdbId: 843,
        reason:
          "Rain soaked noodle alleys and lingering glances turn restrained longing into lush midnight cinema.",
      },
      {
        tmdbId: 976893,
        reason:
          "Quiet cassette tapes, Tokyo twilight, and gentle urban routine offer a meditative nightcap.",
      },
    ],
  },
  {
    slug: "cozy-autumn-mysteries-zero-gore",
    title: "Cozy Autumn Mysteries with Zero Gore",
    description:
      "Crisp sweaters, creaky mansions, clever suspects, and sharp whodunit puzzles you can enjoy with tea.",
    prompt: "Cozy autumn mysteries with zero gore",
    movies: [
      {
        tmdbId: 546554,
        reason:
          "Cable knit sweaters, New England autumn leaves, and a gleeful manor whodunit set the gold standard.",
      },
      {
        tmdbId: 661374,
        reason:
          "A playful puzzle box mystery packed with eccentric suspects, sharp wit, and zero grimness.",
      },
      {
        tmdbId: 15196,
        reason:
          "A stormy mansion, rapid fire farce, and three playful endings keep this classic mystery endlessly cozy.",
      },
      {
        tmdbId: 392044,
        reason:
          "Snowbound sleeper cars, plush vintage cabins, and Hercule Poirot unraveling secrets in style.",
      },
      {
        tmdbId: 120467,
        reason:
          "Pastel alpine corridors, stolen paintings, and storybook caper energy feel like an autumn treat.",
      },
      {
        tmdbId: 640,
        reason:
          "Breezy cat and mouse charm, vintage tailoring, and clever cons keep the stakes light and fun.",
      },
      {
        tmdbId: 1124,
        reason:
          "Gaslit Victorian stages and layered illusions reward close attention without relying on shock value.",
      },
      {
        tmdbId: 161,
        reason:
          "Velvet smooth plotting and effortless banter deliver pure clockwork satisfaction from start to finish.",
      },
    ],
  },
  {
    slug: "smart-heist-thrillers-twist-endings",
    title: "Smart Heist Thrillers with Twist Endings",
    description:
      "Precision plans, double crosses, and jaw dropping third act reveals that reward paying attention.",
    prompt: "Smart heist thrillers with twist endings",
    movies: [
      {
        tmdbId: 27205,
        reason:
          "A multi layered dream heist where every ticking clock and planted idea snaps together at the end.",
      },
      {
        tmdbId: 496243,
        reason:
          "A razor sharp social con that pivots mid film into an unforgettable, breathless thriller.",
      },
      {
        tmdbId: 161,
        reason:
          "Three Las Vegas vaults, eleven specialists, and a reveal that makes you immediately grin.",
      },
      {
        tmdbId: 388,
        reason:
          "A Manhattan bank robbery that hides its real target in plain sight until the very last frame.",
      },
      {
        tmdbId: 1124,
        reason:
          "Two rival magicians trade escalating sleight of hand until a devastating final prestige.",
      },
      {
        tmdbId: 210577,
        reason:
          "Every clue is a carefully staged trap in this icy, razor sharp game of media manipulation.",
      },
      {
        tmdbId: 11324,
        reason:
          "A storm locked asylum investigation that reframes every scene once its final turn lands.",
      },
      {
        tmdbId: 546554,
        reason:
          "Clever misdirection flips the classic murder mystery inside out before sticking a joyous landing.",
      },
      {
        tmdbId: 640,
        reason:
          "Audacious real world grifts and effortless charm keep you guessing how he slips away next.",
      },
    ],
  },
  {
    slug: "sun-drenched-european-summer-romance",
    title: "Sun Drenched European Summer Romance",
    description:
      "Golden hour walks, cobblestone piazzas, fleeting conversations, and aching warm weather nostalgia.",
    prompt: "Sun drenched European summer romance",
    movies: [
      {
        tmdbId: 76,
        reason:
          "One golden evening wandering Vienna on foot captures the magic of meeting someone at the right moment.",
      },
      {
        tmdbId: 80,
        reason:
          "Late afternoon sunlight across Paris cafes turns an 80 minute real time reunion into pure electricity.",
      },
      {
        tmdbId: 398818,
        reason:
          "Languid northern Italian bike rides, peach orchards, and piano afternoons ache with summer longing.",
      },
      {
        tmdbId: 531428,
        reason:
          "Wind swept Brittany cliffs and crackling candlelight build one of cinema's most unforgettable love stories.",
      },
      {
        tmdbId: 194,
        reason:
          "Sunlit Montmartre streets and whimsical daydreaming wrap Paris in warm golden nostalgia.",
      },
      {
        tmdbId: 804,
        reason:
          "Vespa rides, gelato on the Spanish Steps, and timeless charm make Rome feel effortlessly romantic.",
      },
      {
        tmdbId: 660982,
        reason:
          "Bright Oslo summer nights and tender growing pains capture modern love with startling honesty.",
      },
      {
        tmdbId: 666277,
        reason:
          "Though set across Seoul and New York, its golden hour walks and bittersweet longing share the exact heartbeat.",
      },
    ],
  },
  {
    slug: "lonely-space-sci-fi-philosophical-stakes",
    title: "Lonely Space Sci Fi with Philosophical Stakes",
    description:
      "Quiet starfields, cosmic awe, and deeply human questions about time, memory, and what makes us real.",
    prompt: "Lonely space sci-fi with philosophical stakes",
    movies: [
      {
        tmdbId: 157336,
        reason:
          "Relativity, vast silence beyond Saturn, and a parent's promise fuse hard science with raw emotion.",
      },
      {
        tmdbId: 329865,
        reason:
          "First contact told through linguistics and grief asks how knowing your future changes how you live.",
      },
      {
        tmdbId: 62,
        reason:
          "Silent orbital waltzes and an inscrutable monolith remain the ultimate meditation on human evolution.",
      },
      {
        tmdbId: 17431,
        reason:
          "One worker nearing the end of a three year lunar shift uncovers an eerie question about identity.",
      },
      {
        tmdbId: 593,
        reason:
          "A haunted space station orbiting a sentient ocean turns memory and guilt into hypnotic cinema.",
      },
      {
        tmdbId: 264660,
        reason:
          "An isolated glass compound and a razor sharp Turing test probe consciousness with quiet dread.",
      },
      {
        tmdbId: 152601,
        reason:
          "Warm near future solitude explores intimacy and connection when love crosses the human boundary.",
      },
      {
        tmdbId: 10681,
        reason:
          "A solitary little robot tending an empty Earth delivers wordless poetry and quiet cosmic wonder.",
      },
      {
        tmdbId: 335984,
        reason:
          "Vast desolate horizons and a replicant searching for a soul turn grand sci fi into elegiac reflection.",
      },
    ],
  },
  {
    slug: "bittersweet-found-family-road-trips",
    title: "Bittersweet Found Family Road Trips",
    description:
      "Open highways, imperfect companions, unexpected detours, and warm stories that leave you smiling through tears.",
    prompt: "Found family road trips that feel bittersweet",
    movies: [
      {
        tmdbId: 773,
        reason:
          "A sputtering yellow VW van and a gloriously messy family turn a chaotic pageant trip into pure heart.",
      },
      {
        tmdbId: 840430,
        reason:
          "Three lonely souls stranded over a snowy holiday break forge an unexpectedly tender makeshift family.",
      },
      {
        tmdbId: 235,
        reason:
          "Four boys walking down summer railroad tracks capture the fleeting ache of growing up together.",
      },
      {
        tmdbId: 116745,
        reason:
          "Skateboarding down Icelandic highways turns a quiet daydreamer's journey into a burst of wonder.",
      },
      {
        tmdbId: 212778,
        reason:
          "A cross country Cuban sandwich food truck reconnects a father, son, and best friend over sizzling food.",
      },
      {
        tmdbId: 129,
        reason:
          "A winding train across flooded spirit waters and oddball allies turn a lost girl's trek into magic.",
      },
      {
        tmdbId: 545611,
        reason:
          "Wild multiverse detours ultimately bring a fractured family back to one tender parking lot conversation.",
      },
      {
        tmdbId: 120,
        reason:
          "Nine unlikely travelers crossing Middle earth set the bar for loyalty forged along an impossible road.",
      },
    ],
  },
  {
    slug: "comfort-cinema-rainy-sunday",
    title: "Comfort Cinema for a Rainy Sunday",
    description:
      "Warm blankets, gentle humor, gorgeous craft, and generous films that leave the world feeling softer.",
    prompt: "Warm comfort movies for a slow rainy Sunday afternoon",
    movies: [
      {
        tmdbId: 346648,
        reason:
          "Marmalade sandwiches, storybook London, and boundless kindness make this pure cinematic sunshine.",
      },
      {
        tmdbId: 16859,
        reason:
          "A seaside bakery, broomstick deliveries, and gentle self discovery soothe burnout in 100 minutes.",
      },
      {
        tmdbId: 8392,
        reason:
          "Rainy bus stops, summer gardens, and wide eyed wonder turn quiet childhood afternoons into magic.",
      },
      {
        tmdbId: 194,
        reason:
          "Tiny acts of mischief, accordion melodies, and warm Parisian color feel like a hug.",
      },
      {
        tmdbId: 212778,
        reason:
          "Low stakes joy, upbeat music, and mouthwatering cooking scenes make every minute breezy.",
      },
      {
        tmdbId: 120467,
        reason:
          "Whimsical pastries, miniature symmetry, and deadpan charm invite you straight into a cozy storybook.",
      },
      {
        tmdbId: 313369,
        reason:
          "Technicolor jazz, starry hills, and soaring melodies sweep you away even with a bittersweet smile.",
      },
      {
        tmdbId: 840430,
        reason:
          "Crackling fireplaces, dry wit, and genuine warmth make this an instant cold weather classic.",
      },
    ],
  },
  {
    slug: "mind-bending-psychological-puzzles",
    title: "Mind Bending Psychological Puzzles",
    description:
      "Unreliable memories, fractured timelines, and uncanny atmospheres that keep you theorizing long after credits roll.",
    prompt: "Mind bending psychological thrillers and memory puzzles",
    movies: [
      {
        tmdbId: 38,
        reason:
          "Collapsing memories of a past love turn sci fi romance into a dazzling emotional labyrinth.",
      },
      {
        tmdbId: 27205,
        reason:
          "Nested dreamscapes and spinning totems blur waking reality with breathless momentum.",
      },
      {
        tmdbId: 11324,
        reason:
          "Foggy island corridors and fractured recollections keep shifting the ground beneath your feet.",
      },
      {
        tmdbId: 419430,
        reason:
          "Razor sharp social tension and hypnotic dread build toward a brilliantly engineered reveal.",
      },
      {
        tmdbId: 603,
        reason:
          "Questioning simulated reality paired with iconic action still hits like lightning.",
      },
      {
        tmdbId: 372058,
        reason:
          "Body swaps, twilight comets, and tangled timelines weave a puzzle that breaks your heart open.",
      },
      {
        tmdbId: 694,
        reason:
          "Snowed in hotel hallways and creeping cabin fever remain the pinnacle of uncanny psychological dread.",
      },
      {
        tmdbId: 545611,
        reason:
          "Fractured parallel lives collide in an exhilarating meditation on regret and choosing kindness.",
      },
      {
        tmdbId: 210577,
        reason:
          "Dueling diaries and shifting sympathies turn a domestic disappearance into a gripping mind game.",
      },
    ],
  },
];
