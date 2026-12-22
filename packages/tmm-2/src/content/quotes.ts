export interface Quote {
  text: string;
  who: string;
  where: string;
  date: string;
  url: string;
}

/** Every line is a real quote, checked against its source. Never add one without a source. */
export const QUOTES: ReadonlyArray<Quote> = [
  {
    text: "I would build a great wall, and nobody builds walls better than me, believe me, and I'll build them very inexpensively, I will build a great, great wall on our southern border. And I will have Mexico pay for that wall. Mark my words.",
    who: "Donald Trump",
    where: "campaign announcement",
    date: "2015-06-16",
    url: "https://www.cbsnews.com/news/transcript-donald-trump-announces-his-presidential-candidacy/",
  },
  {
    text: "If I were running The View, I'd fire Rosie. I'd look her right in that fat, ugly face of hers and say, 'Rosie, you're fired.'",
    who: "Donald Trump",
    where: "Entertainment Tonight",
    date: "2006",
    url: "https://www.theguardian.com/us-news/2016/oct/08/trumps-misogyny-problem-how-donald-has-repeatedly-targeted-women",
  },
  {
    text: "All of the women on The Apprentice flirted with me - consciously or unconsciously. That's to be expected.",
    who: "Donald Trump",
    where: "How to Get Rich",
    date: "2004",
    url: "https://en.wikiquote.org/wiki/Donald_Trump",
  },
  {
    text: "Part of the beauty of me is that I'm very rich.",
    who: "Donald Trump",
    where: "Good Morning America",
    date: "2011-03-17",
    url: "https://abcnews.com/Politics/donald-trump-president-trump-weighs-sheen-palin-obama/story?id=13154163",
  },
  {
    text: "I've said if Ivanka weren't my daughter, perhaps I'd be dating her.",
    who: "Donald Trump",
    where: "The View",
    date: "2006",
    url: "https://www.today.com/popculture/trump-jokes-he-d-date-daughter-wbna11714379",
  },
  {
    text: "My fingers are long and beautiful, as, it has been well documented, are various other parts of my body.",
    who: "Donald Trump",
    where: "Page Six",
    date: "2011",
    url: "https://nypost.com/2011/04/03/trump-card/",
  },
  {
    text: "The point is that you can't be too greedy.",
    who: "Donald Trump",
    where: "The Art of the Deal",
    date: "1987",
    url: "https://en.wikiquote.org/wiki/The_Art_of_the_Deal",
  },
  {
    text: "My twitter has become so powerful that I can actually make my enemies tell the truth.",
    who: "Donald Trump",
    where: "Twitter",
    date: "2012-10-17",
    url: "https://x.com/realDonaldTrump/status/258584864163500033",
  },
];
