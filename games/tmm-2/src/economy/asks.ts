import type { EraId } from "./eras.ts";

/** What hiring somebody costs, and the first and the last raise. The raises between climb by equal steps. */
type Asks = readonly [hire: number, first: number, last: number];

/**
 * What his people cost, by the era. Set amounts, so that somebody can be out of reach at first and cheap by
 * the end. Hiring somebody is priced for a point of the era: at about what he makes by then, with a click a
 * second, it costs 12% of what they add in one stay. The first raise costs at least 60% of hiring them, and the last
 * is for late in the era and at least three times the first, so that whoever gives every raise he can loses about as
 * much by it as whoever gives none. Whoever is around when an era opens is priced for its opening. Fred Trump's are
 * set by hand. Anthony Scaramucci is dear until the middle of his era: he costs about a third of what he brings
 * somebody who clicks for all of his 11 seconds. `pnpm simulate` says what a good player makes.
 */
export const ASKS: Readonly<Record<EraId, Readonly<Record<string, Asks>>>> = {
  "trust-fund-kid": {
    "fred-trump": [0.1, 2, 8000],
    "john-barron": [0.77, 0.46, 62],
    "matthew-calamari": [2.3, 1.4, 83],
    "roy-cohn": [5.4, 3.2, 110],
    "abe-beame": [6.2, 3.7, 79],
    "stanley-friedman": [14, 8.5, 160],
    "louise-sunshine": [51, 31, 140],
    "andy-warhol": [79, 48, 140],
    "ivana-trump": [89, 54, 160],
    "barbara-res": [99, 60, 180],
  },
  casinos: {
    "stanley-friedman": [2500, 1500, 180_000],
    "matthew-calamari": [6900, 4100, 94_000],
    "fred-trump": [8600, 5100, 110_000],
    "john-barron": [9000, 5400, 69_000],
    "roy-cohn": [42_000, 25_000, 130_000],
    "allen-weisselberg": [62_000, 37_000, 220_000],
    "louise-sunshine": [88_000, 53_000, 160_000],
    "tony-schwartz": [110_000, 64_000, 190_000],
    "doug-flutie": [350_000, 210_000, 640_000],
    "ivana-trump": [530_000, 320_000, 960_000],
    "barbara-res": [550_000, 330_000, 990_000],
    "robert-trump": [1.5e6, 910_000, 2.7e6],
  },
  apprentice: {
    "george-ross": [2.7e6, 1.6e6, 2.9e7],
    "mark-burnett": [5.8e6, 3.5e6, 2.1e7],
    "matthew-calamari": [6.2e6, 3.7e6, 1.5e7],
    "carolyn-kepcher": [1.6e7, 9.8e6, 2.9e7],
    "allen-weisselberg": [3.8e7, 2.3e7, 6.8e7],
    "michael-cohen": [5e7, 3e7, 9e7],
    "bill-rancic": [6.7e7, 4e7, 1.2e8],
    "felix-sater": [6.9e7, 4.2e7, 1.2e8],
    "dennis-rodman": [8.8e7, 5.3e7, 1.6e8],
    "keith-schiller": [1.9e8, 1.1e8, 3.4e8],
    omarosa: [2.5e8, 1.5e8, 4.5e8],
    "the-children": [5.7e8, 3.4e8, 1e9],
  },
  "first-term": {
    "billy-bush": [4.6e8, 2.8e8, 4.5e10],
    "harold-bornstein": [1e9, 6.1e8, 4.5e10],
    "allen-weisselberg": [2.1e9, 1.3e9, 1.6e11],
    "keith-schiller": [2.3e9, 1.4e9, 3.6e10],
    omarosa: [9.7e9, 5.8e9, 6.5e10],
    "steve-bannon": [1e10, 6e9, 4.8e10],
    "sean-spicer": [1.2e10, 7.2e9, 5.3e10],
    "the-children": [1.2e10, 7.3e9, 1.3e11],
    "rudy-giuliani": [3.1e10, 1.8e10, 6.3e10],
    "michael-cohen": [1.1e11, 6.5e10, 1.9e11],
    "rex-tillerson": [1.5e11, 9e10, 2.7e11],
    "mike-pence": [2.4e11, 1.4e11, 4.3e11],
    "anthony-scaramucci": [4.1e13, 2.5e13, 7.5e13],
  },
  exile: {
    "walt-nauta": [1.1e12, 6.8e11, 1.1e15],
    "rudy-giuliani": [4e12, 2.4e12, 8.3e14],
    "alina-habba": [7.9e12, 4.7e12, 9e14],
    "allen-weisselberg": [1e13, 6.2e12, 2.2e15],
    "mike-lindell": [1.1e13, 6.3e12, 2e15],
    "sidney-powell": [6.3e13, 3.8e13, 9e14],
    "the-children": [1.2e14, 7.4e13, 1.7e15],
    "bill-zanker": [3.1e14, 1.8e14, 9.7e14],
    "jd-vance": [5.9e14, 3.6e14, 1.7e15],
    "natalie-harp": [6.9e14, 4.2e14, 1.2e15],
    "andy-and-wes": [8.6e14, 5.2e14, 1.5e15],
  },
  "second-term": {
    "rudy-giuliani": [3.3e16, 2e16, 6.4e20],
    "mike-lindell": [1.6e17, 9.7e16, 1.6e21],
    "jd-vance": [6.6e17, 4e17, 1.3e21],
    "the-children": [1.6e18, 9.4e17, 1.3e21],
    "elon-musk": [1.1e19, 6.6e18, 6.3e20],
    "kristi-noem": [2.4e19, 1.5e19, 1.2e21],
    "pete-hegseth": [7.6e19, 4.6e19, 2.9e20],
  },
};
