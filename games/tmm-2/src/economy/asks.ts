import type { EraId } from "./eras.ts";

/** What hiring somebody costs, and the first and the last raise. The raises between climb by equal steps. */
type Asks = readonly [hire: number, first: number, last: number];

/**
 * What his people cost, by the era. Set amounts, so that somebody can be out of reach at first and cheap by
 * the end. Hiring somebody is priced for a point of the era: at about what a good player makes by then, it
 * costs 15% of what they add in one stay. The first raise is for a little later and the last for late in the
 * era, and each costs 4% of what it adds in one stay, so that whoever gives every raise he can loses little
 * by it. Whoever is around when an era opens is priced for its opening. Fred Trump's are set by hand, from the first
 * minute to the seventh. `pnpm simulate` says what a good player makes.
 */
export const ASKS: Readonly<Record<EraId, Readonly<Record<string, Asks>>>> = {
  "trust-fund-kid": {
    "john-barron": [0.05, 0.05, 20],
    "fred-trump": [0.1, 2, 8000],
    "matthew-calamari": [0.23, 0.23, 26],
    "roy-cohn": [2.1, 2.1, 270],
    "abe-beame": [4.8, 4.8, 190],
    "stanley-friedman": [11, 11, 400],
    "louise-sunshine": [39, 39, 330],
    "barbara-res": [66, 66, 280],
    "ivana-trump": [67, 67, 240],
    "andy-warhol": [78, 78, 120],
  },
  casinos: {
    "john-barron": [1100, 1100, 42_000],
    "matthew-calamari": [1200, 1200, 57_000],
    "stanley-friedman": [2300, 2300, 860_000],
    "fred-trump": [3800, 3800, 64_000],
    "tony-schwartz": [5900, 5900, 51_000],
    "doug-flutie": [21_000, 21_000, 44_000],
    "louise-sunshine": [35_000, 35_000, 710_000],
    "allen-weisselberg": [45_000, 45_000, 1e6],
    "roy-cohn": [53_000, 53_000, 590_000],
    "ivana-trump": [170_000, 170_000, 510_000],
    "barbara-res": [280_000, 280_000, 610_000],
    "robert-trump": [2e6, 2e6, 2e6],
  },
  apprentice: {
    "matthew-calamari": [3.7e6, 3.7e6, 2.7e7],
    "george-ross": [1.4e7, 1.4e7, 4e8],
    "mark-burnett": [4.3e7, 4.3e7, 2.8e8],
    "dennis-rodman": [6.1e7, 6.1e7, 6.1e7],
    "carolyn-kepcher": [9.2e7, 9.2e7, 2.2e8],
    "michael-cohen": [2.8e8, 2.8e8, 2.9e8],
    "allen-weisselberg": [3.2e8, 3.2e8, 4.7e8],
    "bill-rancic": [4e8, 4e8, 4e8],
    "felix-sater": [4e8, 4e8, 4e8],
    "keith-schiller": [1.2e9, 1.2e9, 1.2e9],
    omarosa: [1.7e9, 1.7e9, 1.7e9],
    "the-children": [3.3e9, 3.3e9, 3.3e9],
  },
  "first-term": {
    "billy-bush": [2.4e8, 2.4e8, 1.2e11],
    "sean-spicer": [2.8e9, 2.8e9, 1.4e11],
    "harold-bornstein": [3.8e9, 3.8e9, 9.1e11],
    "steve-bannon": [5.2e9, 5.2e9, 1.2e11],
    "allen-weisselberg": [5.5e9, 5.5e9, 3.3e12],
    "rudy-giuliani": [6.3e9, 6.3e9, 1.7e11],
    "keith-schiller": [1.3e10, 1.3e10, 7.3e11],
    "the-children": [2.1e10, 2.1e10, 2.6e12],
    omarosa: [2.4e10, 2.4e10, 1.3e12],
    "anthony-scaramucci": [3.2e10, 3.2e10, 7.6e11],
    "rex-tillerson": [1.6e11, 1.6e11, 1.7e12],
    "michael-cohen": [2.1e11, 2.1e11, 2.1e12],
    "mike-pence": [7.8e11, 7.8e11, 2.6e12],
  },
  exile: {
    "rudy-giuliani": [6.8e12, 6.8e12, 8.7e14],
    "alina-habba": [8.9e12, 8.9e12, 9.4e14],
    "walt-nauta": [2.1e13, 2.1e13, 9.1e15],
    "allen-weisselberg": [5.4e13, 5.4e13, 1.7e16],
    "mike-lindell": [7.6e13, 7.6e13, 1.6e16],
    "sidney-powell": [2.5e14, 2.5e14, 7.3e15],
    "jd-vance": [2.5e14, 2.5e14, 1.4e16],
    "the-children": [2.8e14, 2.8e14, 1.4e16],
    "bill-zanker": [2.9e14, 2.9e14, 7.8e15],
    "andy-and-wes": [1.1e15, 1.1e15, 8.1e15],
    "natalie-harp": [1.4e15, 1.4e15, 9.8e15],
  },
  "second-term": {
    "rudy-giuliani": [3.3e16, 3.3e16, 4.8e20],
    "mike-lindell": [1.6e18, 1.6e18, 8.9e21],
    "jd-vance": [4.5e18, 8.7e18, 7.4e21],
    "the-children": [1.1e19, 2.1e19, 7.4e21],
    "elon-musk": [1.6e20, 1.6e20, 3.6e21],
    "kristi-noem": [2.6e20, 2.6e20, 7e21],
    "pete-hegseth": [1.1e21, 1.1e21, 1.6e21],
  },
};
