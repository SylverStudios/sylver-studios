import type { PersonDef } from "../cabinet.ts";

/** Elon was allowed 130 days. */
const SPECIAL_EMPLOYEE = 130;

/** Nobody here is fired. They are thanked, and given a job nobody has heard of. */
export const SECOND_TERM_PEOPLE: ReadonlyArray<PersonDef> = [
  {
    id: "elon-musk",
    name: "Elon Musk",
    first: "Elon",
    they: "he",
    opens: "second-term",
    leaves: "second-term",
    hotkey: "u",
    basePrice: 1.5e19,
    job: { kind: "cuts", target: "all", times: 1.25, label: "PRICES" },
    shelfLife: SPECIAL_EMPLOYEE,
    deeds: [
      {
        name: "Nukes",
        note: "The people who look after the nuclear weapons. Most were asked back that week.",
        source:
          "https://apnews.com/article/nuclear-doge-firings-trump-federal-916e6819104f04f44c345b7dde4904d5",
        second_source:
          "https://www.news10.com/news/ap-doge-reversal-firings-of-us-nuclear-weapons-workers-halted/",
      },
      {
        name: "Ebola",
        note: "Ebola prevention. He told the Cabinet that one was an accident.",
        source:
          "https://www.npr.org/sections/goats-and-soda/2025/02/27/g-s1-50929/elon-musk-ebola-usaid",
        second_source:
          "https://www.businessinsider.com/elon-musk-doge-ebola-prevention-trump-cabinet-meeting-2025-2",
      },
      {
        name: "$8bn",
        note: "A canceled contract worth $8 billion, he said. It was worth $8 million.",
        source: "https://www.nytimes.com/2025/02/18/upshot/doge-contracts-musk-trump.html",
        second_source:
          "https://www.usatoday.com/story/news/politics/2025/02/19/doge-said-it-cut-8-billion-contract-8-million/79176949007/",
      },
    ],
    hired: ["HE BROUGHT A CHAINSAW", "EVERYTHING IN THE SHOP COSTS LESS. SOMETHING WILL BREAK."],
    turned: ["ELON READ YOUR BILL", "HE CALLED IT A DISGUSTING ABOMINATION. SEE HIM OUT!"],
    fired: "YOU GAVE HIM A GOLDEN KEY. IT DOES NOT OPEN ANYTHING.",
    left: {
      era: "second-term",
      word: "DONE",
      how: "walk",
      news: ["ELON POSTED!", "HE SAYS YOU WOULD HAVE LOST WITHOUT HIM."],
      text: "Elon's 130 days ran out on May 30, 2025. Six days later he said you would have lost without him.",
      date: "2025-05-30",
      sources: [
        "https://www.theguardian.com/us-news/2025/may/30/elon-musk-leaving-white-house-doge-trump",
        "https://www.axios.com/2025/06/05/elon-musk-trump-election-bill",
      ],
    },
    bark: "cabinet/elon",
    farewell: "cabinet/elon-out",
    quote: {
      text: "This will be his last day, but not really, because he will, always, be with us, helping all the way. Elon is terrific!",
      date: "2025-05-29",
      source: "https://truthsocial.com/@realDonaldTrump/114593895018014960",
      second_source: "https://www.trumpstruth.org/statuses/31292",
    },
    later: {
      text: "I am saddened to watch Elon Musk go completely “off the rails,” essentially becoming a TRAIN WRECK over the past five weeks.",
      date: "2025-07-06",
      source: "https://truthsocial.com/@realDonaldTrump/114808616176041421",
      second_source: "https://www.trumpstruth.org/statuses/31910",
    },
    ended: {
      text: "Elon's 130 days ran out in May 2025. You gave him a golden key. Six days later he said you would have lost without him.",
      date: "2025-05-30",
      sources: [
        "https://www.whitehouse.gov/videos/potus-gives-elon-musk-a-gold-key-to-the-white-house/",
        "https://thehill.com/homenews/administration/5335049-elon-musk-criticizes-trump/",
        "https://www.theguardian.com/us-news/2025/may/30/elon-musk-leaving-white-house-doge-trump",
        "https://news.sky.com/story/musk-appears-with-black-eye-at-white-house-farewell-as-trump-says-hes-not-really-leaving-13376824",
      ],
    },
    sources: [
      "https://www.reuters.com/world/us/musk-calls-trumps-big-beautiful-bill-a-disgusting-abomination-2025-06-03/",
      "https://www.axios.com/2025/06/05/elon-musk-trump-election-bill",
      "https://www.cnbc.com/2025/06/05/trump-musk-bill-nasa-ev.html",
      "https://www.foxnews.com/politics/musk-says-trump-would-have-lost-2024-election-without-him-big-beautiful-bill-feud-continues",
      "https://www.reuters.com/world/us/elon-musk-wields-chainsaw-conservative-gathering-gift-argentinas-milei-2025-02-21/",
      "https://apnews.com/article/musk-chainsaw-trump-doge-6568e9e0cfc42ad6cdcfd58a409eb312",
    ],
  },
  {
    id: "kristi-noem",
    name: "Kristi Noem",
    first: "Kristi",
    they: "she",
    opens: "second-term",
    leaves: "second-term",
    hotkey: "n",
    basePrice: 7.7e18,
    job: { kind: "boost", target: "property", times: 3, label: "INCOME" },
    shelfLife: 100,
    hired: ["SHE'S IN THE AD", "$220 MILLION OF PUBLIC MONEY. SHE HAS A HORSE."],
    turned: [
      "KRISTI LOST HER BLANKET",
      "THE PILOT WAS FIRED FOR IT, REPORTEDLY. THEN REHIRED, TO FLY.",
    ],
    fired: "THE JOB DID NOT EXIST UNTIL YOU GAVE IT TO HER.",
    left: {
      era: "second-term",
      word: "MOVED",
      how: "walk",
      news: ["KRISTI SAID YOU KNEW!", "YOU APPROVED THE ADS, SHE TOLD THE SENATE."],
      text: "Kristi was moved on March 5, 2026, to a job that had not existed the day before.",
      date: "2026-03-05",
      sources: [
        "https://www.nytimes.com/2026/03/05/us/politics/kristi-noem-markwayne-mullin-trump.html",
        "https://time.com/7382975/kristi-noem-new-job-shield-of-americas/",
      ],
    },
    bark: "cabinet/noem",
    farewell: "farewell-her",
    quote: {
      text: "The current Secretary, Kristi Noem, who has served us well, and has had numerous and spectacular results (especially on the Border!), will be moving to be Special Envoy for The Shield of the Americas",
      date: "2026-03-05",
      source: "https://truthsocial.com/@realDonaldTrump/116178030946996760",
      second_source: "https://www.trumpstruth.org/statuses/37156",
    },
    ended: {
      text: "Kristi was the first secretary out in the second term, in March 2026. She was moved to a job that had not existed the day before.",
      date: "2026-03-05",
      sources: [
        "https://www.nytimes.com/2026/03/05/us/politics/kristi-noem-markwayne-mullin-trump.html",
        "https://apnews.com/article/trump-homeland-security-noem-mullin-38c583b3cef97b4ef60d84b8f8b5961a",
        "https://www.axios.com/2026/03/05/kristi-noem-trump-ice-dhs",
        "https://www.bbc.com/news/articles/cx20zw32lpgo",
        "https://www.cbsnews.com/news/kristi-noem-no-longer-trump-envoy-shield-of-the-americas/",
      ],
    },
    sources: [
      "https://www.reuters.com/world/us/top-noem-aide-entered-cockpit-before-firing-pilot-over-missing-blanket-sources-2026-02-23/",
      "https://www.nbcnews.com/politics/trump-administration/trump-was-not-thrilled-kristi-noem-ad-campaign-self-deportation-rcna262050",
      "https://thehill.com/homenews/senate/5764784-kristi-noem-kennedy-ad-campaign/",
      "https://www.propublica.org/article/kristi-noem-dhs-ad-campaign-strategy-group",
      "https://reason.com/2026/03/04/dhs-spent-220-million-on-ads-featuring-kristi-noem-both-parties-grilled-her-about-it-in-the-senate/",
      "https://avweb.com/aviation-news/military-aviation/pilot-fired-over-kristi-noem-missing-blanket/",
      "https://www.reuters.com/world/us/trump-says-he-didnt-sign-off-200-million-border-security-ad-campaign-2026-03-05/",
      "https://thehill.com/policy/national-security/5769663-noem-trump-ad-campaign-dispute/",
      "https://time.com/7382975/kristi-noem-new-job-shield-of-americas/",
    ],
  },
];
