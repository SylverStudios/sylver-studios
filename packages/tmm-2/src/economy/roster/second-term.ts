import type { PersonDef } from "../cabinet.ts";

/** Elon was allowed 130 days. */
const SPECIAL_EMPLOYEE = 130;

/** Nobody is fired in the second term. They are thanked, and given a job nobody has heard of. */
export const SECOND_TERM_PEOPLE: ReadonlyArray<PersonDef> = [
  {
    id: "elon-musk",
    name: "Elon Musk",
    first: "Elon",
    they: "he",
    opens: "second-term",
    leaves: "second-term",
    exit: "promoted",
    hotkey: "x",
    basePrice: 8e15,
    priceRatio: 9,
    job: { kind: "cuts", target: "all", perLevel: 0.25, label: "PRICES" },
    shelfLife: SPECIAL_EMPLOYEE,
    level: "Cut",
    deeds: [
      {
        name: "Nukes",
        note: "The people who look after the nuclear weapons. Most were asked back that week.",
        source:
          "https://apnews.com/article/nuclear-doge-firings-trump-federal-916e6819104f04f44c345b7dde4904d5",
      },
      {
        name: "Ebola",
        note: "Ebola prevention. He told the Cabinet that one was an accident.",
        source:
          "https://www.npr.org/sections/goats-and-soda/2025/02/27/g-s1-50929/elon-musk-ebola-usaid",
      },
      {
        name: "$8bn",
        note: "A canceled contract worth $8 billion, he said. It was worth $8 million.",
        source: "https://www.nytimes.com/2025/02/18/upshot/doge-contracts-musk-trump.html",
      },
    ],
    hired: ["HE BROUGHT A CHAINSAW", "EVERYTHING IN THE SHOP COSTS LESS. SOMETHING WILL BREAK."],
    turned: ["ELON READ YOUR BILL", "HE CALLED IT A DISGUSTING ABOMINATION. SEE HIM OUT!"],
    flipped: ["ELON POSTED!", "HE SAYS YOU WOULD HAVE LOST WITHOUT HIM."],
    promotion: "HOLDER OF A GOLDEN KEY",
    fired: "IT DOES NOT OPEN ANYTHING.",
    milestones: { 5: ["5 CUTS", "NOBODY IS LEFT TO COUNT THE SAVINGS."] },
    bark: "cabinet/elon",
    farewell: "cabinet/thanks",
    quote: {
      text: "This will be his last day, but not really, because he will, always, be with us, helping all the way. Elon is terrific!",
      date: "2025-05-29",
      source: "https://truthsocial.com/@realDonaldTrump/114593895018014960",
    },
    later: {
      text: "I am saddened to watch Elon Musk go completely “off the rails,” essentially becoming a TRAIN WRECK over the past five weeks.",
      date: "2025-07-06",
      source: "https://truthsocial.com/@realDonaldTrump/114808616176041421",
    },
    ended: {
      text: "Elon's 130 days ran out in May 2025. You gave him a golden key. Six days later he said you would have lost without him.",
      date: "2025-05-30",
      sources: [
        "https://www.whitehouse.gov/videos/potus-gives-elon-musk-a-gold-key-to-the-white-house/",
        "https://thehill.com/homenews/administration/5335049-elon-musk-criticizes-trump/",
      ],
    },
    sources: [
      "https://www.reuters.com/world/us/musk-calls-trumps-big-beautiful-bill-a-disgusting-abomination-2025-06-03/",
      "https://www.axios.com/2025/06/05/elon-musk-trump-election-bill",
    ],
  },
  {
    id: "kristi-noem",
    name: "Kristi Noem",
    first: "Kristi",
    they: "she",
    opens: "second-term",
    leaves: "second-term",
    exit: "promoted",
    hotkey: "n",
    basePrice: 4e15,
    priceRatio: 9,
    job: { kind: "boost", target: "property", starts: 5, perLevel: 0.5, label: "RENT" },
    shelfLife: 140,
    level: "Ad",
    hired: ["SHE'S IN THE AD", "$220 MILLION OF PUBLIC MONEY. SHE HAS A HORSE."],
    turned: [
      "KRISTI LOST HER BLANKET",
      "THE PILOT WAS FIRED FOR IT, REPORTEDLY. THEN REHIRED, TO FLY.",
    ],
    flipped: ["KRISTI SAID YOU KNEW!", "YOU APPROVED THE ADS, SHE TOLD THE SENATE."],
    promotion: "SPECIAL ENVOY FOR THE SHIELD OF THE AMERICAS",
    fired: "THE JOB DID NOT EXIST UNTIL YOU GAVE IT TO HER.",
    milestones: { 5: ["5 ADS", "THE HORSE NOW HAS AN AGENT."] },
    bark: "hire",
    farewell: "farewell-her",
    quote: {
      text: "The current Secretary, Kristi Noem, who has served us well, and has had numerous and spectacular results (especially on the Border!), will be moving to be Special Envoy for The Shield of the Americas",
      date: "2026-03-05",
      source: "https://truthsocial.com/@realDonaldTrump/116178030946996760",
    },
    ended: {
      text: "Kristi was the first out in the second term, in March 2026. She was moved to a job that had not existed the day before.",
      date: "2026-03-05",
      sources: [
        "https://www.nytimes.com/2026/03/05/us/politics/kristi-noem-markwayne-mullin-trump.html",
        "https://apnews.com/article/trump-homeland-security-noem-mullin-38c583b3cef97b4ef60d84b8f8b5961a",
      ],
    },
    sources: [
      "https://www.reuters.com/world/us/top-noem-aide-entered-cockpit-before-firing-pilot-over-missing-blanket-sources-2026-02-23/",
      "https://www.nbcnews.com/politics/trump-administration/trump-was-not-thrilled-kristi-noem-ad-campaign-self-deportation-rcna262050",
      "https://thehill.com/homenews/senate/5764784-kristi-noem-kennedy-ad-campaign/",
    ],
  },
];
