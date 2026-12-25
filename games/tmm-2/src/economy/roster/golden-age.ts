import type { PersonDef } from "../cabinet.ts";

export const GOLDEN_AGE_PEOPLE: ReadonlyArray<PersonDef> = [
  {
    id: "pete-hegseth",
    name: "Pete Hegseth",
    first: "Pete",
    they: "he",
    opens: "golden-age",
    hotkey: "h",
    basePrice: 3.1e22,
    job: { kind: "bursts", times: 1.5, label: "FIRINGS" },
    habit: { what: "leaked", every: 30, amount: 6 },
    shelfLife: 90,
    hired: ["LIVE FROM THE PENTAGON", "HE HOSTED FOX & FRIENDS WEEKEND. CONFIRMED 50-50."],
    turned: [
      "PETE TEXTED THE WAR PLANS",
      "THE EDITOR OF THE ATLANTIC WAS IN THE CHAT. MOVE HIM ALONG!",
    ],
    fired: "SAME JOB. SCARIER STATIONERY.",
    bark: "hire",
    farewell: "cabinet/thanks",
    quote: {
      text: 'I agree that Pete is a "Bad Ass," but actually, for the position of Secretary of War, that is exactly what I want.',
      date: "2026-12-03",
      source: "https://truthsocial.com/@realDonaldTrump/117722534629698996",
      second_source: "https://www.trumpstruth.org/statuses/43798",
    },
    ended: {
      text: "Pete is still in office. In 2025 you signed an order letting him go by Secretary of War. Congress never made it law.",
      date: "2025-09-05",
      sources: [
        "https://www.reuters.com/world/us/trump-orders-return-us-war-department-2025-09-05/",
        "https://www.whitehouse.gov/fact-sheets/2025/09/fact-sheet-president-donald-j-trump-restores-the-united-states-department-of-war/",
        "https://www.militarytimes.com/news/2026/12/09/congress-drops-pentagon-request-to-rename-defense-department-to-department-of-war/",
        "https://abcnews.com/Politics/congress-rejects-trumps-department-war-change/story?id=138799969",
        "https://www.war.gov/About/Secretary-of-war/",
      ],
    },
    sources: [
      "https://apnews.com/article/pete-hegseth-defense-secretary-trump-cabinet-confirmation-12491935023692bce0a04d149663e784",
      "https://www.theatlantic.com/politics/archive/2025/03/trump-administration-accidentally-texted-me-its-war-plans/682151/",
      "https://www.nbcnews.com/politics/trump-administration/atlantic-publishes-full-signal-chat-messages-showing-military-plans-us-rcna198148",
      "https://www.senate.gov/legislative/LIS/roll_call_votes/vote1191/vote_119_1_00015.htm",
      "https://deadline.com/2025/01/pete-hegseth-confirmed-defense-secretary-1236267619/",
      "https://www.axios.com/2025/03/26/atlantic-signal-trump-hegseth-war-plans-yemen",
      "https://apnews.com/article/hegseth-atlantic-war-plans-signal-yemen-houthis-c0addd08c627ab01a37ea63621cb695e",
    ],
  },
];
