export const TUNING = {
  arenaRadius: 1000,
  startRadius: 10,
  criticalRadius: 56,

  player: {
    baseTopSpeed: 150,
    topSpeedSizeExp: 0.55,
    accelTime: 0.4 / 0.85,
    releaseDragFactor: 0.5,
    reverseAccelFactor: 2,
    gripFactor: 1.35,
    overspeedDecay: 7,
    wallFriction: 0.8,
  },

  growth: {
    efficiency: 0.095,
    efficiencySizeExp: 0.5,
    tierRadii: [12.5, 22.2, 37.8],
    levelBase: 120,
    levelExp: 1.9,
  },

  capsid: {
    start: 3,
    spillFraction: 0.12,
    invulnTime: 1.2,
    knockback: 300,
    spillReturn: 0.85,
    damageHitboxScale: 0.84,
    killerHold: 1.4,
  },

  lunge: {
    speedMult: 2.6,
    exitMult: 1.15,
    duration: 0.22,
    cooldown: 1.5,
    refundFloor: 0.6,
    invulnTime: 0.15,
    pounceBonus: 0.25,
    aimMemory: 0.6,
    aimDeliberate: 0.3,
  },

  frenzy: {
    window: 2.0,
    scorePerStack: 0.1,
    scoreCap: 3,
    biomassPerStack: 0.02,
    biomassCap: 0.5,
    callouts: [10, 20, 30],
  },

  graze: {
    gapBase: 3,
    gapPerRadius: 0.28,
    cooldown: 2,
    scorePerRadius: 0.6,
  },

  director: {
    basePopulation: 30,
    populationAreaExp: 0.22,
    maxPopulation: 70,
    largerShareStart: 0.4,
    largerShareEnd: 0.15,
    guaranteeEdible: 3,
    guaranteeScreens: 1.5,
    spawnPerSecond: 14,
    cullSmallRatio: 0.26,
    staleAge: 24,
    cullDistanceScreens: 2.2,
    moteShare: 0.12,
    bossPopulationScale: 0.2,
    inViewMin: 8,
    inViewMax: 14,
    edgeFillPerSecond: 6,
    graceTime: 20,
    graceSafeScreens: 0.5,
    graceFadeTime: 15,
    debutGap: 2.5,
    introGap: 0,
    rimFoodBand: 100,
    rimFoodKeep: 1,
    rimFoodShiftMin: 120,
    rimFoodShiftMax: 200,
    rimFoodInBoss: true,
    recycleSpecies: "",
    recycleFrom: 0.75,
    recycleRedInView: 1.6,
    recycleGap: 0.5,
    recycleClear: 1.25,
    recycleEvery: 1.5,
    reserveMin: 0,
    reserveMax: 0,
    nativeRecycle: null,
  },

  boss: {
    warningTime: 2.6,
    introTime: 2.4,
  },

  outbreak: {
    slowmoTime: 1.4,
    swellTime: 1.6,
    pullTime: 2.2,
  },
} as const;

export type Tuning = typeof TUNING;
