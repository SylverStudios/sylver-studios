export const MUTATION_TUNING = {
  chain: {
    chance: 0.2,
    chancePerStack: 0.15,
    virions: 3,
    shrink: 0.08,
    speedMult: 2.2,
    homing: 7,
    life: 2.2,
    rangeScreens: 0.75,
    maxLive: 30,
    /** A meal at least this fraction of your pre-meal radius is big enough to roll. */
    bigMeal: 0.6,
    /** A meal Singularity pulled in rolls at this fraction of the chance. */
    pulledChance: 0.5,
  },
  sense: {
    speed: 0.15,
    speedPerStack: 0.05,
    closingDot: 0.6,
    minSpeed: 0.3,
    rangeScreens: 1,
  },
  adrenaline: {
    slow: 0.35,
    duration: 0.6,
    durationPerStack: 0.3,
    cooldown: 6,
    cooldownPerStack: -1,
    lookahead: 0.32,
    gapRadii: 3,
  },
  parasite: {
    cooldown: 12,
    drain: 0.2,
    latchTime: 0.9,
    /** Steering at least this far outward (cosine from the host's centre) peels you off. */
    peel: 0.5,
    /** The host stays quiet only until you separate, and never longer than this. */
    quietMax: 1,
    minChunks: 3,
    maxChunks: 6,
  },
  lysis: {
    /** Clear room past the landing, in your radii, plus what a neighbour covers in the response time. */
    landingRoom: 0.5,
    response: 0.4,
    /** After the DASH ends the passed body stays quiet only until you separate, at most this long. */
    quietAfter: 0.3,
    /** A press's promise still holds for a contact this long after the DASH ends (its exit coast). */
    promiseGrace: 0.2,
    /** A press re-aimed further than this from the shown outcome's direction (radians) is a deliberate re-aim. */
    reaim: 0.06,
    /** A completed pass pays this share of the passed body's area, once, at plain food efficiency. */
    passPay: 0.05,
  },
  fever: {
    /** Spent DASHes with a meal that light the reserve; the next one vents. */
    heat: 5,
    /** Vent reach past your edge, in your radii. */
    ventRadius: 8,
    /** Radius share a vent takes from each ordinary threat in reach. */
    ventShrink: 0.3,
  },
  tail: {
    /** Fork reach from the eaten cell, past each target's edge, in your radii. */
    reach: 5,
    targets: 2,
    /** Mass share each fork takes, by rank. */
    shrink: [0.05, 0.08],
  },
  pup: {
    /** A newly edible cell is claimable within this many of your radii. */
    reach: 6,
    /** Your head start on a claimed cell, in seconds; the pup holds longer while you close on it. */
    headStart: 0.8,
    /** The longest the pup waits on a cell you are closing on. */
    maxWait: 2,
    /** The stick counts as aimed at the claim past this deflection, within `commitCone` radians of it. */
    commitStick: 0.2,
    commitCone: Math.PI / 4,
    /** Biomass the pup's catch pays you. */
    pay: 0.6,
    /** Swim speed as a share of your top speed. */
    speed: 1.25,
    /** Pup radius as a share of yours. */
    size: 0.35,
    /** Home behind your rear rim, in your radii from your centre. */
    home: 1.7,
    /** A shrink this recent made the flip. */
    flipWindow: 0.3,
    /** The drawn spring toward the first bite of a feed DASH, in seconds: only the sprite and tether move, never the pup. */
    springTime: 0.45,
    /**
     * MEASURED TRIAL, off by default: on the first bite of a feed DASH with no flip claimed, one small scrap of
     * that meal is left at the bite for the pup only, worth this share of the meal at the pup's pay.
     */
    scrapTrial: false as boolean,
    scrapShare: 0.12,
    scrapLife: 3,
    /**
     * First sight (on; set false to turn it off cleanly): a real flip the pup could not see (off screen or out of
     * reach) is remembered this many seconds; the first time one is seen and in reach while the pup is idle, it
     * marks the nearest once.
     */
    sightTrial: true as boolean,
    sightMemory: 3,
    /**
     * Spotter (on; set false to turn it off cleanly): when you bite the marked cell inside your head start, the pup
     * darts in beside the bite and that meal pays this share of its immediate biomass on top. Not a second meal: it
     * counts toward no proc.
     */
    spotter: true as boolean,
    spotterShare: 0.15,
  },
  singularity: {
    every: 12,
    pullTime: 0.85,
    /** Biomass a pulled meal pays. */
    pulledPay: 0.6,
  },
  mitosis: {
    /** Clone radius as a share of yours. */
    size: 0.4,
    /** Biomass a clone's catch pays you. */
    pay: 0.6,
  },
  bigGame: {
    /** A meal at least this fraction of your pre-meal radius is big. */
    big: 0.6,
    /** Extra biomass on the big meal after a smaller one. */
    bonus: 0.12,
  },
  /** Secondary shrink (virions, spores) per body: at most this share of its mass per window. */
  payload: {
    /** A personal meal at least this share of your pre-meal radius releases the ripple. */
    bigMeal: 0.6,
    /** Ripple reach from the eaten cell to a target's rim, in your radii. */
    reach: 4,
    /** Most cells one ripple flips, by rank. */
    flips: [2, 3],
    /** A red cell up to this multiple of your edible line can be flipped. */
    margin: 1.15,
    /** A flipped cell lands at this share of your edible line. */
    under: 0.97,
  },
  budding: {
    /** Catches a bud makes before it swims home, and the longest it forages. */
    catches: 3,
    forage: 6,
    /** Bud radius as a share of yours, and its swim speeds as shares of your top speed. */
    size: 0.4,
    speed: 1,
    homeSpeed: 1.4,
    /** Biomass each catch pays you on the bud's return. */
    pay: 0.6,
    /** It never races your approach: a cell you steer at past this deflection within this cone stays yours. */
    stick: 0.2,
    cone: Math.PI / 6,
    /** Food this close to your rim, in your radii, is yours to take. */
    yours: 1,
    /** A bud that has not reached you this long after it turned home is lost. */
    homeLimit: 5,
    /** It forages only within this many of your radii, so you see it work; with nothing to catch it keeps beside you at `idle`. */
    leash: 5,
    idle: 2.5,
  },
  rush: {
    /** Speed bonus while you steer at a primed target. */
    boost: 0.12,
    /** Longest a prime lasts, in seconds. */
    time: 1,
    /** A newly edible cell can be primed for this long after it flips. */
    window: 1,
    /** The stick counts as aimed past this deflection, within `cone` radians of the target. */
    stick: 0.2,
    cone: Math.PI / 6,
    /** A flip this soon after a shrink was assisted, not your own outgrowth. */
    assistWindow: 0.3,
  },
  shrinkCap: {
    mass: 0.25,
    windowS: 1,
  },
  overdrive: {
    frenzy: 10,
    speed: 0.2,
    chemotaxis: 2,
  },
  hive: {
    count: 3,
    size: 0.3,
    orbit: 2.4,
    /** A personal meal at least this share of your radius sends the swarm. */
    bigMeal: 0.6,
    /** Patch centre, in your radii ahead along your heading; a pounce sends it farther. */
    fan: 6,
    pounceFan: 9,
    /** The patch's reach around its centre, in your radii, and the units' spread across your heading while they search. */
    patch: 3.5,
    spread: 1.2,
    /** A cell you steer at within this many of your radii of your rim stays yours (Budding's cone, nearer reach). */
    aimed: 3,
    /** The patch centre stays this share of the shorter screen side inside the view. */
    inset: 0.12,
    /** Seconds out before turning back, catches before turning back early, and the share of a meal each catch pays. */
    hunt: 2.4,
    catches: 3,
    pay: 0.6,
    /** Unit speed out and home, as a share of your top speed; seconds home before a trip is lost. */
    outSpeed: 1.6,
    homeSpeed: 1.9,
    homeLimit: 4,
    /** A unit is home within this many of your radii of your centre (plus its own radius). */
    dock: 1.5,
    /** At home while you swim faster than this share of top speed, the trio gathers ahead of you: this many of your radii out, this far apart (radians). */
    gatherSpeed: 0.3,
    gather: 1.8,
    gatherArc: 0.45,
  },
  hunger: {
    step: 1,
    fastSpeed: 0.6,
  },
  weave: {
    /** A pass counts as close within this many of your radii outside the attack's damage boundary. */
    band: 0.6,
    /** She must swim faster than this share of top speed somewhere inside the band: weaving, not standing in the way. */
    pace: 0.35,
    /** Most Weave steps between two personal meals. */
    steps: 2,
  },
  lysogeny: {
    /** A DASH's first meal plants a host when the cell's radius is this share of yours before the bite (inclusive). */
    min: 0.25,
    max: 0.6,
    /** Shares of the meal's full gain: paid at the bite, paid when you swim back through the ripe host, and settled at a phase boundary instead. */
    now: 0.5,
    later: 1.5,
    settle: 0.5,
    /** You cash a ripe host once your centre is within your radius plus this share of the host's. */
    reach: 0.5,
    /** The host's centre stays this far (world units, plus its radius) inside the dish wall, or nothing is planted. */
    edge: 8,
  },
  speedBoostRate: 8,
} as const;
