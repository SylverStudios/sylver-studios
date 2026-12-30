import type { EraId } from "./eras.ts";

/** What hiring somebody costs, and the first and the last raise. The raises between climb by equal steps. */
type Asks = readonly [hire: number, first: number, last: number];

/**
 * What his people cost, by the era. Set amounts, so that somebody can be out of reach at first and cheap by
 * the end. Hiring somebody is priced for a point of the era: at about what a good player makes by then, it
 * costs a fifth of what they add in one stay. The first raise is for a little later and the last for late in
 * the era, and each costs a tenth of what it adds in one stay. Fred Trump's are set by hand, from the first
 * minute to the seventh. `pnpm simulate` says what a good player makes.
 */
export const ASKS: Readonly<Record<EraId, Readonly<Record<string, Asks>>>> = {
  "trust-fund-kid": {
    "john-barron": [0.07, 0.07, 49],
    "fred-trump": [0.1, 2, 8000],
    "matthew-calamari": [0.31, 0.31, 66],
    "roy-cohn": [2.8, 4.2, 690],
    "abe-beame": [6.3, 6.3, 480],
    "stanley-friedman": [15, 21, 990],
    "louise-sunshine": [52, 52, 820],
    "barbara-res": [88, 88, 710],
    "ivana-trump": [89, 89, 590],
    "andy-warhol": [100, 100, 300],
  },
  casinos: {
    "john-barron": [1500, 1500, 110_000],
    "matthew-calamari": [1600, 1600, 140_000],
    "stanley-friedman": [3100, 3100, 2.1e6],
    "fred-trump": [5100, 5100, 160_000],
    "tony-schwartz": [7900, 7900, 130_000],
    "doug-flutie": [28_000, 28_000, 110_000],
    "roy-cohn": [71_000, 71_000, 1.5e6],
    "allen-weisselberg": [150_000, 150_000, 2.5e6],
    "louise-sunshine": [200_000, 200_000, 1.8e6],
    "ivana-trump": [220_000, 220_000, 1.3e6],
    "barbara-res": [370_000, 370_000, 1.5e6],
    "robert-trump": [2.6e6, 2.6e6, 2.6e6],
  },
  apprentice: {
    "matthew-calamari": [5e6, 5e6, 6.6e7],
    "george-ross": [1.9e7, 2.5e7, 1e9],
    "mark-burnett": [5.7e7, 5.7e7, 7.1e8],
    "dennis-rodman": [8.1e7, 8.1e7, 8.1e7],
    "carolyn-kepcher": [1.2e8, 1.2e8, 5.5e8],
    "michael-cohen": [3.8e8, 3.8e8, 7.3e8],
    "allen-weisselberg": [4.3e8, 4.3e8, 1.2e9],
    "bill-rancic": [5.3e8, 5.3e8, 5.3e8],
    "felix-sater": [5.3e8, 5.3e8, 5.3e8],
    "keith-schiller": [1.6e9, 1.6e9, 1.6e9],
    omarosa: [2.2e9, 2.2e9, 2.2e9],
    "the-children": [4.4e9, 4.4e9, 4.4e9],
  },
  "first-term": {
    "billy-bush": [3.2e8, 2.7e9, 3e11],
    "sean-spicer": [3.8e9, 3.9e9, 3.5e11],
    "harold-bornstein": [5.1e9, 2.6e10, 2.3e12],
    "steve-bannon": [6.9e9, 1.2e10, 3.1e11],
    "rudy-giuliani": [8.4e9, 8.4e9, 4.2e11],
    "keith-schiller": [1.8e10, 9.1e10, 1.8e12],
    "allen-weisselberg": [3.5e10, 5.3e10, 8.3e12],
    "anthony-scaramucci": [4.3e10, 4.3e10, 1.9e12],
    "rex-tillerson": [2.2e11, 2.2e11, 4.2e12],
    omarosa: [2.9e11, 2.9e11, 3.3e12],
    "michael-cohen": [2.9e11, 2.9e11, 5.2e12],
    "mike-pence": [1e12, 1e12, 6.5e12],
    "the-children": [1.3e12, 1.3e12, 6.5e12],
  },
  exile: {
    "rudy-giuliani": [9.1e12, 9.1e12, 2.2e15],
    "alina-habba": [1.2e13, 1.2e13, 2.4e15],
    "walt-nauta": [2.7e13, 2.8e13, 2.3e16],
    "mike-lindell": [1e14, 1e14, 4.1e16],
    "allen-weisselberg": [1.3e14, 1.3e14, 4.3e16],
    "sidney-powell": [3.3e14, 3.3e14, 1.8e16],
    "jd-vance": [3.4e14, 3.4e14, 3.4e16],
    "bill-zanker": [3.9e14, 3.9e14, 1.9e16],
    "andy-and-wes": [1.5e15, 1.5e15, 2e16],
    "natalie-harp": [1.8e15, 1.8e15, 2.5e16],
    "the-children": [2e15, 2e15, 3.4e16],
  },
  "second-term": {
    "rudy-giuliani": [4.4e16, 1.8e17, 1.2e21],
    "mike-lindell": [2.1e18, 2.1e18, 2.2e22],
    "jd-vance": [6e18, 2.2e19, 1.9e22],
    "elon-musk": [2.2e20, 2.2e20, 9.1e21],
    "the-children": [3e20, 3.5e20, 1.9e22],
    "kristi-noem": [3.4e20, 3.6e20, 1.7e22],
    "pete-hegseth": [1.4e21, 1.4e21, 4.1e21],
  },
};
