/** What stands for each case. The rest get the gavel. */
export const PICTURES = {
  "trump-university": "grift/trump-university",
  foundation: "grift/foundation",
  "impeachment-1": "heat/impeachment-1",
  "impeachment-2": "heat/capitol",
  "impeachment-3": "heat/capitol",
  "find-votes": "heat/capitol",
  "twitter-ban": "heat/twitter-ban",
  documents: "heat/documents",
  "jan-6-indictment": "heat/jan-6-indictment",
  "georgia-mugshot": "heat/georgia-mugshot",
  "gag-order": "heat/gag-order",
  "hush-money": "heat/hush-money",
  "civil-fraud": "heat/civil-fraud",
  "carroll-1": "heat/carroll-2",
  "carroll-2": "heat/carroll-2",
  epstein: "heat/epstein",
  "tariffs-struck": "heat/tariffs-struck",
} satisfies Readonly<Record<string, `${string}/${string}`>>;

const pictures = new Map<string, string>(Object.entries(PICTURES));

export const pictureOf = (id: string): string => pictures.get(id) ?? "heat/gavel";
