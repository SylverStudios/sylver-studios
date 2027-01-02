# How the game fits together

Two halves. `src/economy` is the whole game as plain data and pure functions, with no Phaser. The rest shows it. A `GameState` goes in, a new one comes out, and `null` means the check bounced.

A game is six eras (`src/economy/eras.ts`): Trust-Fund Kid, Casinos, The Apprentice, the First Term, Exile and the Second Term. You pay for real things, they are yours at once, and about two in five come with something to decide. Each era ends when the last thing in it is bought.

- **`src/economy`** has the state, the clock, the cronies, the save, and `mechanics.ts`, which lists what plugs into it.
- **`src/mechanics`** has a folder for each thing that plugs in. `works` is the largest: everything he buys, the cards and the shop.
- **`src/map`** draws the map of each era, and `play.ts` what happens on it.
- **`src/scene.ts`** is the one scene. It turns the state into what is on the screen, and presses into changes. The pieces are in `src/ui`, `src/juice`, `src/audio` and `src/art`.
- **`src/playtest`** has the simulated player, and the switch that starts any era while the game is an alpha.

## Words

- **Visitors** cross the screen: the eagle, the windmill, the subpoena (`src/mechanics/visitors`). Some offer a choice. They leave on their own, and they never hold the game.
- **Dilemmas** are cards that hold the game until they are answered, in the middle of the screen: he has bought something, and somebody wants something (`src/mechanics/works/dilemmas.ts`). They wait in a line of their own. While one is up no visitor comes, nothing can be bought, and time goes on for `DOZE.after` seconds. Then everything waits for the answer. The word is ours alone, and never on the screen.
- **Events** are neither. A `GameEvent` is one part of the code telling the others what has just happened.

## Versions and the changelog

The version is in `package.json`, and so is the word for how finished the game is (`stage`, which the formatter keeps last). The player sees both on the opening card and on the settings page, as "ALPHA 0.1.0". The changelog opens from the dock. A save's version is another matter.

Every pull request that changes the game raises it, from 0.MINOR.PATCH:

- **How the game plays changes**, which includes any new mechanic or number: raise MINOR, set PATCH to 0, and add an entry at the top of `src/content/changelog.json` with the version, the date and at least one line. A line is one plain sentence to the player ("you") about what plays differently.
- **Anything else** (fixes, art, text, sound, tests): raise PATCH. It needs no entry.

`changelog.test.ts` fails when MINOR has gone up without an entry. Nothing can tell that a mechanic changed and MINOR did not, so that part is up to you.

While `stage` is "alpha" the settings page also has PLAYTEST: SWITCH ERAS. See "Switching eras" at the end.

## The rules

`src/mechanics/works` has everything he buys and every card about it.

- **Rules.** `model.ts` holds all of them in one slot, `works`, and `balance.ts` every number.
- **Kinds.** `kind` in `things.json` says what becomes of a thing. A `building` stands and pays for good. The other three happen once, give Fame: a `product` pays a lot at first and fades to nothing, a `stunt` pays one lump when it is over, and a `moment` gives only Fame, but twice as much. `ONCE` in `balance.ts` has their numbers. The `finale` ends its era, and is for sale once he has the rest (`restOf` in `model.ts` says what is still in the way). Choose by what the thing really was.
- **Fame** is a percentage on everything he owns, for good. `fameOf` adds it up from what he has bought, so nothing about it is saved. It is the figure under his money and nothing more to look at.
- **Prices.** The things of an era are in `things.json` in the order he had them, and their prices climb in that order by equal steps. The shop shows the cheapest he has not bought. `deal` is how well he really did out of a building, from `steal` through `good`, `poor` and `dud`, and makes it pay more or less for its price (`DEALS`), so that they are not all alike and it pays to read the row. Without one it is as good as most, and that is what it gets when the record does not say. Whatever brings a crony along is never below that, or they would come too late.
- **Buying further.** A building can be bought into again and again (`putIn`, `MORE`): each time adds what it paid at first and costs more. Only in its own era, and only while it is his. `works.more` counts the times after the first. On the map it grows in what its era is made of (`growth.ts`): more floors, lights and a flag, then neon, then his name on a board, and gold leaf only from the First term on. That is worked out from its own picture, so nothing has to be drawn. A new era needs a row in `LOOKS`.
- **Golden upgrades.** `upgrades.json` has at most one for a building: something real about that very property, with its source. Once he has put money in `needs` times it takes over the row of its thing, in gold on dark, and multiplies what that one thing pays (`UPGRADE`). Until he buys it that thing takes no ordinary upgrade. Every thing has its own, so several can be on offer at once. The small squares on a row count toward it. Afterwards the thing keeps a star and gold leaf behind its picture in the shop, and a star over it on the map. `golden` in `looks.ts` has its colors for each era. The last three eras put a gold edge on every row, so judge any change there first.
- **The groups.** `group` in `things.json` says which tab a thing is on, whatever its `kind`, and `TABS` in `things.ts` which groups an era has, from the left: one, two or three. An era with only one has no tabs. A group has to hold enough to be worth a tab, and its name has to be true of nearly everything in it.
- **The lists.** `rowsOf` in `offers.ts` puts a tab in order, and a tab is one list with no headings. At the top is what is new, and under it what he has, each with the dearest first by what it cost at first. So buying a thing that stays turns its row into its upgrade, buying more changes no places, something that happens once leaves the list, and something cheap that he has skipped stays at the top with what is new. For sale at once are the cheapest `NEW_AT_ONCE` of what stays and of what happens once, on all the tabs together. A tab shows no more than that many of them, the cheapest, because all that is new has to be in sight on any screen, and a tab with none shows the next thing that is coming to it. The keys 1 to 9 are for the rows that are in sight, and 0 turns to the next tab. A row says the price and what it adds, and nothing about which is the better buy, because a mark for it would make the choice for him. A dot on an arrow or a tab says that he can pay for something past it. Somebody who does not put more into what he has is shown it: when he could pay for that and has spent nothing for eight seconds, the arrow points at the row in sight that earns its price back soonest (`lesson`), in any era, until he has put more in three times. If he can pay for none that is in sight, the list first moves to one that he can, once, and not while a finger or the mouse is on it. The arrow never covers a crony or a chair, and on a phone the row only lights up, because beside it are his phone, his face and his hands. What each dollar brings in is in the story of a building, for whoever asks.
- **The mystery.** Until the finale is for sale, `lists` in `offers.ts` puts a row for it at the top of its own tab once there is room, or nothing else new is left there: its picture as a dark shape, and question marks for every word. It is a row like any other, but `mystery` on its face makes a press or its key explain it (`mysteryTip`) and buy nothing. When the finale comes up for sale a curtain parts over the row (`unveil` in `scene.ts`), as soon as that tab is open. If the row is out of sight the list goes back to the top for it.
- **Dilemmas.** `dilemmas.json` holds what each asks, its answers, and the odds and effects of every outcome. The outcome comes from the seed in the save and the name of the thing, so loading a save again changes nothing. What an outcome costs is fixed when the card opens, in seconds of what he makes. He can give any answer, and what he cannot pay leaves him in the red.
- **What an answer entails.** `entails` in `words.ts` works out what is under every answer by letting each outcome happen (`comeOut`) and asking `changes` what it did, so it is never typed into the data and cannot differ from the outcome. A tick marks what happens in any case and a question mark what may, the better one first whichever is likelier. It is pictures and figures: a bill for money at once, a pile of bills for income, a price tag for what he sells, and the picture of a buff with its seconds.
- **What came of it** is kept in the save as it happened (`Came`): the cash and the income. An answer in `answers` has `red`, which is what it cost, if that left him in the red, and RECEIPTS says so. `changes` makes the rows of the card from that.
- **In the red.** `cash` may be less than nothing, and only `charge` in `economy.ts` makes it so, which only an outcome on a card may call. Anything else that takes money goes through `spend`, which says no, or `earn`, which stops at zero and never puts him deeper into the red. A share of what he has is a share of nothing then. There is no interest and no limit: he earns his way out, and can buy nothing until he has. The counter goes red by itself, and every way of printing money puts a minus before it.
- **Buffs.** An outcome's `buff` names one of the kinds in `buffs.json` and its seconds. It is an ordinary effect that starts when the card is put away, and its name in the save says which card, which kind and how long. `factor` is where the model asks for it, `buff-tray.ts` shows the timers, and the order of `buffs.json` is the order of the pictures in `buffs.png`, `buffs-small.png` and `buffs-tiny.png`. The last picture on each, `RED`, is no buff but the bill for what leaves him in the red. There is room for `MOST` of them beside him, clear of `face` and `grasp` in `trump.ts`, and no card comes up while its answer could leave more.
- **Real money and his.** His is on the stock of his money counter, with a bill. Real money is only in the story, on newsprint, and always has its year: from its own sentence, or from `years` on the card, which `withYears` prints after the sum. A test checks it.
- **Holding the game.** A mechanic with `holds` returning true locks everything for sale, because `canAfford` says no, and stops visitors from coming. A view with `firstKey` gets every key before the shop does.
- **Places.** `at` in `things.json` is where a thing stands on the map. Midtown is meant to be full, but a test keeps at least 40% of every thing in sight once all of them are built. If a new picture fails it, move the thing to the nearest free spot.
- **Odds.** Every outcome has its odds in the data, and they decide the result, but a card says nothing about them unless it has `shows_odds`. An answer's `claims` is then printed in place of the real ones.
- **Facts.** `things.json` and `dilemmas.json` give the sources of everything told as fact. A thing is told in three lengths: `what` is a line for the shop that says what it is before he buys it, `text` is what it is and why it is worth knowing, for its receipt, and `story` is the rest, a paragraph each, only on its page in RECEIPTS (`sources` says where that is from). The page of a decision opens with the card's own question. The outcome that really happened is marked `really`, and a test checks that it is the likeliest one of the answer he really gave. `also` changes what something else of his pays, and `costs_job` names the crony who is out of work once the card is answered. Any other outcome is only money, or what the thing pays, and never a made-up headline or quote.
- **Balance.** `player.ts` plays it by answering as he really did, by the best odds, by the worst, or without gambling, and buys whatever pays best, whatever comes first in the shop, or only what is new. He posts as soon as he can. `player.test.ts` checks that minding the odds and the prices pays, that nobody gets stuck, and that a good player takes about an hour and three quarters, that never using UPGRADE takes no more than 1.7 times as long in any era, and that never hiring anybody takes no more than half as long again.

### Posting

`src/mechanics/posting`, from The Apprentice on. Every click types a letter of something he really posted (`posts.json`), and sending it starts a frenzy.

- **The numbers** are in `model.ts` and `slot.ts`: `FULL` letters make a post, `FRENZY` is what it pays and for how long, and `NIGHT` doubles it.
- **The frenzy** is in the slot and not in `effects`, because a card holds it up along with the draft. `running` in `buffs.ts` lists it with the others, and `PLACES` has one place more than cards can fill.
- **The count** (`count.ts`) is along the top of the screen: 60/140 while he types. A full post is 140/140 in gold and waits until the player sends it. Clicks pay as always then, and type nothing. The moon is beside it at night.
- **The draft** is under it. `draft.ts` prints the whole post as large as fits, so that a full screen can be sent, and there is no bar. A word is broken only if it is wider than the screen.
- **Where the phone is** is in `spot.ts`: over his hair, or beside his head and behind him. With hardly any room it stands in front of the edge of his hair, clear of his eye, and uses the letters in `small-print.ts`. Buffs keep clear of it, and money in the air passes on its right (`keepRightOf`).
- **The post** lands on the map, leaves by itself, and is in RECEIPTS under POSTED as `post/<number>`. It is not one of the moments and has no MORE.
- **In Exile** Twitter has closed his account. `isBanned` keeps the phone dead until he has Truth Social, which he keeps in the Second term.
- **The pacing test** posts as soon as it can (`posts` in `player.ts`), so the prices from The Apprentice on allow for the frenzies.

### Reading

- **Nothing you must read, everything you can read.** Only a card with a decision has to be pressed, and it locks the shop. Everything else that happens is a receipt or a moment, and stops nothing.
- **The strip** (`strip.ts`) prints what he buys, golden upgrades, clippings, gifts, state fights and a judge's block that ends, one receipt after another from the printer over the map. `RECEIPT_KINDS` lists them and `slips.ts` has their words. Three wait behind the one he reads, and the printer has a red light for each, the third with FULL on it. One that finds it full goes straight to RECEIPTS as a scrap.
- **Tearing.** A press on a receipt or Enter tears it off, and MORE also opens its page in RECEIPTS. Both count as read. Nothing else does: a receipt has no timer, and hangs there for as long as he leaves it. On a phone it rolls up to its name only while a moment needs the room. A torn receipt flies to its button (`flight.ts`), and gets its red dot only there (`holds`).
- **When the strip is still.** How fast he is clicked changes nothing. A decision card, a post, a card about somebody or an open story that lies over the paper sends it up into the printer until that is gone. Asleep, nothing moves. A new era empties it into RECEIPTS. What comes of pressing something that crosses the screen is shouted below the paper, and the next receipt waits until those words are gone (`paper` and `wordsUntil` in `stage.ts`).
- **Moments** (`moments.ts` has their words, `view.ts` draws them) come up where the thing happened: at a crony, the trophy, or a thing that a judge has blocked. Each has a name, a few words and a timer along its foot, which gives it as long as the bubble would give so many words. Five fit on a wide screen and three on a tall one. When another comes, the one with the least time left makes way. None ever waits its turn.
- **Staying.** The timer stands still and lights up while a mouse or a finger is on a moment, and then goes on from there. A click or a short tap on one puts it away at once, and that press does nothing else. Only MORE opens the whole story, on the spot, one at a time. A finger has 44 pixels to hit it in. The story has an X and no timer. It shuts with the X or with the next press anywhere else, which still does its own job.
- **A card stands alone.** Nothing announces one: it comes straight up, and for its first 0.6 seconds (`DEAF_MS`) no press answers it, so that one already on its way decides nothing. A thing that comes with a decision has no receipt, only a page in RECEIPTS, because the card is about to tell it (`bought` in `model.ts`). While a decision card is up every moment and any open story steps out, and comes back when it is put away. A story about the card's own thing closes, because the card tells it.
- **Nothing is half hidden.** Whatever is open to be read is in front. A moment or the arrow that would show from behind it is taken away until it closes, and a moment's timer waits (`isUnder`). A shout that would cross it waits too, and is dropped after six seconds (`banner.ts`). On a phone a shout covers the whole of the nameplate and the dock, and a story that needs more than the map covers whole rows.
- **The names on the map stay.** Pointing at something never takes one away: a tooltip is drawn over the map, and hides no name. A story, a card, a post of his or a shout takes away only the names it covers, one by one (`hideNames`), and a moment only the sign. Each name is a piece of its own in `maps.json`, listed under `names` in `SHEETS`.
- **Where they go.** `spot.ts` finds the nearest free place on the map, whatever the moment is about, so none touches the news, the dock or his money. It never covers his hands (`reach` in `trump.ts`).
- **An item** is a name and nothing else: `thing/mar-a-lago`, `fired/fred-trump`, `clipping/pizza/0`. `readings.ts` turns a name into words and a picture, `sheet.ts` prints it, and a save drops names that mean nothing anymore. For something new, add its name there, in `moment-kinds.ts` and in `moments.ts` or `slips.ts`, and `tell` it from `model.ts`, which hears every event and looks at the state.
- **MORE** is on a moment only if `readings.ts` has a story for it, and a story says more than its moment did. The browser test presses it on every kind in `moment-kinds.ts`, so a new kind needs a way to come up there.
- **Once a run.** `seen` keeps the same thing from coming up twice.
- **RECEIPTS** (`book.ts`) has everything bought, every decision, whoever left and how, what he posted, and the news, newest first, and lasts from run to run. A decision goes in when its card is put away. It opens with the first button of the dock. `chapterOf` says which page something belongs on. Pressing a thing on the map opens its story there. The page has the most there is: the story, the golden upgrade and the sources to press. One that does not fit scrolls (`src/ui/scroller.ts`) by the wheel, a finger, the keys or the bar beside it, and so does a story on the map. The print never gets smaller to make room. The wheel moves it as far as the browser says (`Roll.wheel`): a trackpad's many small steps count at once, and only a mouse's notch glides. The way back and the strip along its top stay.
- **Swiping** (`src/ui/leaf.ts`). A finger that goes sideways turns to the next page of the same kind: the next entry of a tab in RECEIPTS, the next page of its list, or the next page of What's New. It never changes the tab, and does nothing past the first or the last. The start of a swipe says whether it goes across or along, and it stays that way. A page puts what is swiped in `overlays.leaf.add`, and says there what comes next. Whatever is pressed on it goes through `hold`, so that a finger that swipes presses nothing.
- **A press that closes a page** is for that page alone. The map listens to the whole screen, so it asks `floor.closed`, which holds until the next frame. A finger gets the nearest thing within 9 pixels.
- **What is new** has a red dot, never a number, until its story has been open: from its line in RECEIPTS, with MORE, or by pressing the thing on the map. Opening RECEIPTS reads nothing by itself. What a card has just shown whole goes in as read: a decision with the thing it was about, and a post. Letting a moment go by, or pressing it away, reads nothing. `unread` in the save has one name for each line, the latest, so news about somebody makes their line new again. A tab, the arrows between pages and the button have a dot while anything behind them is new. Whatever `unread` an overlay is filled with counts for its button in the dock. Achievements work the same way.
- **In the shop** a thing shows its picture, place, year and what it pays, and not its story, which its receipt tells once it is bought. On the map it says what it does now. This comes up under a mouse, or under a finger that is held on it, which then buys nothing. HOLD TO READ is printed over the list, until somebody has done it once. `story` in `button.ts` is what makes a whole button do this. It opens on the map, off the cronies, and so does what a buff says on a phone.
- **What stays out:** the ticker, words and money in the air, shouts, and whatever has to be caught.

### The First Term

- **Gold.** `gilded` lists the gold states: those named in the `lights` of a thing he has. Only the 30 he won in 2016 are named, so the sign stops at 60%. Pressing one he lost calls `tryState`, which takes a few seconds of income and nothing more. The map shows a sheet of gold sliding off.
- **The card that lies.** The two elections are the only cards with `shows_odds`, and every one of their answers has a `claims`. The first one lies. The second prints the last real forecast, and he wins whatever he says. A test keeps it that way.
- **The count.** An era whose last thing has a card does not end when it is bought. Putting the card away starts `count` in the `works` slot, and `COUNT` in `balance.ts` has every number of it. Five states peel in turn. `holdDown` stops one for as long as he pays and his grip lasts, and then it goes. It runs only while somebody is watching, and nothing else stops for it.
- **Noon.** When the last of the five has gone, `left` is set, all the gold falls and the era ends a few seconds later. From then on a thing with `office: true` in `things.json` pays nothing, in every later era too. Give that only to money that came to his own businesses because he was the president.
- **Pieces of the map.** Besides `<state>`, `maps.json` has `<state> 1` to `4` and `<state> blue` for the five that peel, and `<state> sheet` for each one he lost.

### Exile

- **Cases.** `cases.json` holds what is served on him. A case is a decision card with a name, a year and a picture of its own, because he never buys it and nothing on the map stands for it. It comes when he owns `served` things of its era, so by how far he has got and never by the clock. Its card comes straight up like any other, with its name and date along the top. Whatever a case costs, he may owe it (`costOf` is 0), so the sensible answer is never out of reach. A case without `served` belongs to the First Term. It comes after the last state has gone and before noon on January 20 (`BEFORE_NOON`), `COUNT.asks` seconds after the one before it.
- **Infamy.** An outcome with `infamy` adds that many steps of `INFAMY` percent to what his merchandise pays, and all the merchandise he has sold starts selling again. `infamyOf` adds it up from the answers, so nothing about it is saved. It comes only from cases, and shows only as a word beside Fame.
- **E. Jean Carroll.** Her case only ever costs him money. It has no `infamy` and pays nothing, whatever he says, and a test keeps it that way.
- **The map.** It is the map of 2020 without its gold. Only the 25 states he held are in any `lights`, so the sign stops at 50%.
- **The end.** Putting the election's card away starts `returned`, and `RETURN` in `balance.ts` has every number of it. Six states turn gold in the order in which they were called, and then the era is over. `<state> 1` to `3` in `maps.json` are the gold on its way.

### The Second Term

`src/mechanics/second-term` holds what is this era's own, in one slot of its own: tributes, fights with states and judges.

- **Tributes.** `tributes.json` has what he was really given. One comes `TRIBUTES.first` seconds in and then one every `TRIBUTES.every`, in the order of the list, less those whose `needs` he has not bought. Nobody can refuse one. One he misses comes back after all the others. Each has a bearer of its own in `BEARERS` in `view.ts`, which says how it comes, waits and goes. Beside him they come and go on the right and stop short of `FACE`; on a phone they cross over the map. Nothing may ever rest on his face or hands. `checks` makes one tribute into several, each pressed by itself, and the last pays double.
- **The crown** goes on his head with `trump.wear` for as long as its buff runs, and into the room after that.
- **The room** is the First Term's with gold added. `furniture` in `room.ts` says what is there: `gold-7` once he has seven things, `gift-crown` once he has been given the crown.
- **Fights.** The 31 states of 2024 are gold from the start. The other 19 are in `fights.json`, and come up one by one as he buys. A state turns gold when he picks the fight, however it ended. The hat goes on sale only when all 50 are gold.
- **Judges.** `judges.json` has who blocked which thing of his. It comes `waits` seconds after he buys the thing, which then pays nothing for `seconds`, less `lifts` where a higher court really lifted it. `end` says how it stands in court, with the date, because a block that runs out here may still hold there. Check them all before a release.
- **Cards.** A case may come with an event and not with a number of things: `when` is `hired/<person>`, `gone/<person>`, `gift/<tribute>` or `fights/<how many>`.
- **Steps.** `steps` on a thing in `things.json` is what it comes to each time he puts more into it, as far as it ever really went: China is 10%, 20%, 54%, 104% and 145%.

### Adding an era

Name it in `eras.ts` first, and the compiler lists what else it needs: its look, its music, its years on the ticker and the words on the curtain. The rest is what you buy in it, its cards, its map and who is around.

1. **`balance.ts`.** Add the era to the end of `PLAYED`: its map's name, the name of its two map pictures, the prices of its first and last thing and of what ends it, and `payback`, how many seconds the first and the last building take to earn back their price before anything multiplies it. `fame` is what a moment gives. Start the prices a little under what the era before ended on, because he brings money with him.
2. **`things.json`.** One entry for each thing, with its `era` and `kind`, in the order he had them. What ends the era has the kind `finale` and comes last. A name of more than 16 letters goes on a second line on the shop button, over the price.
3. **`dilemmas.json`.** About two in five things get one.
4. **Pictures.** `public/art/works/<id>.png` for the map (at most about 40 wide), `-shop` (44 by 46 at most) and `-big` (128 by 127 at most). A taller big one makes the card cover the cash on a phone.
5. **The map.** `<sheet>.png` is the bare map, 384 by 236, and `<sheet>-lit.png` holds every piece that a thing can light, packed together. `maps.json` says where each piece is and where it goes. `lights` in `things.json` names the pieces. Keep everything between 62 and 322 across, which is what a phone shows.
6. **`src/map/map.ts`.** Add the era to `SHEETS`: what the sign over the map says and the color of an unbuilt thing.
7. **The changelog and the version.**

The last page, the end of the game, the loading of pictures and the tests follow `PLAYED`.

`player.test.ts` fails if a sensible player's era takes under 2.5 minutes or over 15, or if there are ever 150 seconds with nothing to buy, decide or press. Tune it with `pnpm simulate`.

## Adding a mechanic

A mechanic is a folder in `src/mechanics`. List its rules in `src/economy/mechanics.ts`, its files in `src/mechanics/assets.ts` and its view where `src/scene.ts` makes its `Views`, or the game goes without it. They take turns in the order of the first list. The folder's name is the mechanic's id.

| File            | What it holds                                                             |
| --------------- | ------------------------------------------------------------------------- |
| `model.ts`      | Its rules. The default export is `defineMechanic(slot, hooks)`. Required. |
| `model.test.ts` | Tests of those rules                                                      |
| `view.ts`       | What it looks like. The default export is a `MakeView`.                   |
| `assets.ts`     | Its files. The default export is a `MechanicAssets`.                      |

`src/mechanics/statistics` is a small real one. `src/economy/mechanics.test.ts` has a made-up one, the Diet Coke button, that uses every hook.

### Rules: `model.ts`

```ts
export const cans = defineSlot("diet-coke", { fizz: 0 }, object({ fizz: number() }));

export default defineMechanic(cans, {
  unlock: "casinos",
  react: (state, { type }) =>
    type === "click" ? cans.put(state, { fizz: cans.of(state).fizz + 1 }) : state,
});
```

- **State and saving.** `slot.of(state)` reads your slice and `slot.put(state, patch)` changes it. It is saved for you, and checked against the schema on loading. A slice that does not fit starts over alone. Give every field a default with `optional(...)`, so that a damaged one costs no more than itself.
- **Income.** `income` is a stream of your own. `modifiers` multiply other income for as long as you return them. For a timed boost, call `addEffect(state, { id, target, multiplier, secondsLeft })`. A target is `click`, `withdrawal`, `property` (whatever his things pay), `all` or one mechanic's id. A click pays a cent and what he makes in three seconds (`CLICK` in `src/economy/balance.ts`), the same in every era. What he owns pays little by itself, so reading unlocks little and clicking carries the game. The coins and bills that fly about go up through all of `MONEY` as he makes more in all, silently (`billOf`): they are only a picture, and say nothing of what a click pays.
- **Time.** `advance` runs as time passes. When `watching` is false the game is closed or behind a card, so do nothing the player should have seen. It never runs while he is asleep (see "He falls asleep"). If your income changes by itself, `nextChange` says in how many seconds, and no step runs past it.
- **Events.** `react` hears clicks, purchases, hires, firings, flips and new eras. To tell other mechanics something, use `emit(state, { type: "mechanic", from, what })`. That is how RECEIPTS hears that he has posted.
- **Money.** `earn` and `spend` are the only ways to move it. `spend` returns null when it bounces.
- **Starting over.** `keep` returns what survives `restart`. Without it, nothing does. The last page starts over, and so does START OVER on the settings page, which asks first (`src/ui/again-page.ts`).
- **Pacing.** `src/playtest/player.ts` plays the whole game in a few seconds. If a sensible player would use your mechanic, have him do it there.

Nothing here runs before the `unlock` era.

### Looks: `view.ts`

```ts
const view: MakeView = (stage) => {
  const can = stage.scene.add.image(0, 0, "diet-coke/can").setDepth(DEPTH.hud);
  return {
    place: ({ trump }) => can.setPosition(trump.x, trump.y),
    update: (_, before) => {
      /* compare `before` with stage.state */
    },
  };
};
export default view;
```

It runs once, when its era begins or a later save loads, so it never has to hide while locked. `stage` holds the shared pieces: `audio`, `juice`, `banner`, `floor`, `tips`, `shop`, `overlays`, `map`, `trump`, `settings`. Change the game with `stage.act((state) => ...)`, which saves and returns false when it bounced.

- **Regions** are in `src/layout.ts`: `trump` and `era` above the map, `shop` on the right, `dock` at the bottom left. On a phone the shop is at the bottom left and Trump at the bottom right, under the thumbs. `DOCK` is the order of the buttons of the dock, and `dockButton` says where each of them is. `dockPress` is where a press counts for one, all of the way to the next, so do not spread them for a finger. On a phone they are packed at the right, and the era's plate has the rest of the line. `layout.test.ts` keeps them apart at nine screen sizes.
- **Selling things.** `stage.shop.add({ list, order, face, buy, ... })` puts a button in one of the three lists, `build`, `more` or `once`. Their names come from `makeShop`. `build` and `more` are one list on the first tab, each under its name, and `once` has the second to itself. `face` returns null to keep it off the shelf, and its `brief` is what a phone prints. The shop handles holding a button down and its `key`, which works whichever tab is open. No key changes the tab, unless it is to explain a mystery. The tab that is not open has a green dot while he can pay for something on it. An era always starts on the first tab. To point at something for sale, ask `shop.way`, which gives its tab while that is not the open one, and nothing while its row is not all in sight. On a phone there is no room beside the tab, so the tab lights up and nothing covers what is for sale. `shop.bring` moves the list to where it is.
- **The list for sale** scrolls under a wheel, a finger and two arrows, which show only while there is more that way. `shelve` in `src/ui/shelves.ts` says how tall its rows are and where it comes to rest: always with a whole row under the name at the top, and with the last one in sight cut off about halfway, so that it is plain that there is more. A name has its place at the top while its rows go by, and the next one pushes it out. There are only as many buttons in `more` as can be in sight, and `shop.first` says which row the first one stands for now. While the list is on its way somewhere a press on a row only stops it, because it was meant for another. A notch of a mouse wheel is one row. A trackpad's small steps add up, and the list goes a row each time that makes one (`Ratchet` in `src/ui/wheel.ts`), so that it goes as far as the browser says and still rests on whole rows. Nothing moves while there is something to decide or he is asleep. Rows of any height can go behind the tabs, because what is above the list is not drawn (`button.ts`). Nothing that a finger can press is less than `FINGER.least` pixels of the page tall: less than that of a row answers nothing.
- **The table.** The country lies on a table in the room. `src/ui/tilt.ts` is the only code that knows how it is tilted, so ask `stage.map.locate` where a state or a point in map pixels is, and never add an offset yourself. The table belongs to `Room` and the country to `EraMap`.
- **A room in parts** is a `Parts`, one file for each room in `src/art/rooms` (the first is in `src/art/rooms.ts`), with its pictures in `public/art/rooms/<folder>`, named by the era's row in `looks.ts`. The wall repeats both ways. The floor, the skirting and the cornice repeat sideways, and the cornice shows only on a tall screen. What hangs on the wall (`hung`) is one long arrangement around the middle of the map, so a wider or taller screen shows more of it. `aloft` is what hangs from the ceiling, such as a chandelier, with `down` measured from there. What stands in front of the wall is set out once for a wide screen and once for a tall one, from the wall to the player. In both, `by` is what it is measured from, `x` how far its middle is from there, and `up` how high its foot is above the foot of the wall. The floor always starts the same distance above the ticker. A piece measured from the `table` is left out where the table does not stand on the floor. `from` and `to` are the widths of screen that have a place for a piece.
- **An era's look** is a row in `src/art/looks.ts`: its room, and what the panels are made of. It needs `table-<era>.png`, painted so that the land fits `TABLE`. A view that has colors to match takes them in `dress(look)`.
- **Overlays.** `stage.overlays.fill("achievements", page)` says what a card holds. The game counts as unwatched while one is open.
- **Something that happens** is a moment, with `tell` in `src/mechanics/reading/model.ts`. See "Reading" under "The rules". There is nothing he must read, and everything he can.
- **Cards.** One is up at a time, and holds the game until it is answered. Put it up with `stage.floor.ask({ show, hide, bounds })`, draw at `DEPTH.card`, and call `floor.done()` when it is put away. `bounds` keeps anything under the card from answering for it. While it is up, whatever is crossing the screen stands still. The curtain and the last page clear the floor, and the card comes back after them.
- **Shouts.** `banner.show("YOU'RE FIRED!")` puts a few words across the screen for a moment, behind any card.
- **Words.** Anything longer than a line is in the `body` font. Titles, prices and answers are in `title`, and labels in `label`. Where a description may be too long for its place, `fit` in `src/ui/fit.ts` steps it down to `body-small`, and then to small capitals.
- **Money and words in the air.** `juice.burst` flies behind everything printed. `juice.words` stays on the screen and off the cash and the news. Give a run of them the same `as` and each takes the last one's place.
- **Amounts.** `shortMoney` ("$1.25 quintillion") where there is room and in every tooltip, `tightMoney` ("$1.25QI") in small labels and floating words. There is no third way.
- **Tooltips.** Every compact label needs one: `stage.tips.add({ bounds, tip })`. The dotted line under a label is part of the label, so whatever passes in front of one covers both. Anything pressable under a label must ask `tips.claims(pointer)` first.
- **Settings.** `juice` already respects shake and reduced motion. For movement of your own, check `stage.settings.reducedMotion`.
- **Covering the game.** While `covers()` returns true, the game counts as unwatched, nothing under your view can be pressed and every key goes to `key`. Draw at `DEPTH.overlay` or above. The last page does this.
- **Depths** are in `DEPTH` in `src/juice/juice.ts`.

### Files: `assets.ts`

Every key starts with the mechanic's id: `diet-coke/can` is `public/art/diet-coke/can.png`, and `diet-coke/hiss` is `public/audio/diet-coke/hiss.mp3`. Play it with `audio.play("diet-coke/hiss")`.

For his voice, list moments under `voice`, put clips in `public/audio/voice`, and account for them in a `sources-<mechanic>.json` beside them, listed in `src/audio/transcripts.ts`, which the bubble prints his words from. Then call `audio.speak("diet-coke/refreshed")`.

## The space between texts

`src/ui/typography.ts` says how far apart two texts stand, and nothing else does. `tied` is for a heading and what is under it, or a quote and who said it. `paragraph` is for the next text about the same thing, and `section` for where something else begins. Ask `between(gap, above, below)` with the fonts of the two, because the large ones have blank pixels of their own. Words that come as one string, like an explanation, put an empty line between paragraphs with `paragraphs(...)`, and `Paragraphs` prints them. When that makes something too tall for its place, it scrolls. Never take the room from the gaps or the print.

## Tips and touch

Everything explains itself: a mouse hovers, and a finger holds. A tap acts, and explains only where there is nothing to press. Give a button a spot with `press: true` through `stage.tips.add` and press it through `stage.tips.tap(pointer, act)`, which acts when the finger lifts and explains instead if it stays. A second tap soon after the first acts at once, so tap and then hold keeps buying. For something that cannot be had yet, `tips.tell(spot)` explains it after a press or a key. A click of the mouse puts the explanation away, and that one thing stays quiet for as long as the mouse is on it and it is what it was. As soon as something else is under the mouse, even if the mouse has not moved, it is explained. Call `tips.take` or `tips.tap` before the press does anything, because that is when it is noted what was there.

## His voice

`src/audio/lines.ts` has the game's own moments and each `assets.ts` has its mechanic's. A moment is a pool of clips, and `src/audio/voice.ts` decides whether he speaks and which one it is.

- **Pools.** Nothing comes round again until the pool is spent, and a clip another moment has just used goes last. `eras` adds more when an era opens, and they stay. `inOrder` goes from the top instead of at random.
- **Rank.** `bark`, `remark`, `moment`, `showpiece`. A line only cuts off one that matters less, and is dropped otherwise. Use `moment` for something the player did, and `showpiece` for a firing or a curtain.
- **Silence.** `quietMs` is how long he must have been quiet first. After four lines in 75 seconds the barks stop for a while.
- **Things and decisions.** `src/mechanics/works/spoken.json` names the clip for `thing/<id>` and for `outcome/<id>/<answer>/<outcome>`, and in the Second term for `tribute/<id>`. Leave a name out and he is silent: he never says a line that does not fit. Its lines have `prompt`, so one that would come late is dropped, and `only`, so they are fetched for their own era alone.
- **The bubble** (`src/ui/bubble.ts`) prints every line he says out loud, whatever it is about, always in the same place: under his chin, over his tie. Nothing else prints it, so a card, a moment or the curtain never has his spoken words on it. What he wrote (the ticker, his posts, quotes in stories, the post on the curtain of Exile) is not said and does not go there. The words come from the `sources` files of his recordings, through `src/audio/transcripts.ts`. It is as large as the words, has a tail while he talks, and then stays for `lingerOf` them (`src/audio/linger.ts`). It comes out of his mouth with its tail, the tail goes in when he stops talking, and it goes back into his mouth without one. With less motion it just comes and goes. Nothing on it counts down. A new line takes its place at once, even while it goes. It takes no press. Its time stands still while he sleeps and while the game is covered, and nothing from before a curtain or the last page comes back after it. Asleep, it is in the light round him like his face, so it is not in `stage.dusk.covers`.
- **Room for the bubble.** `chin` in `trump.ts` is the top of it, and it ends at the counter or the news. A decision card never covers it: `stage.bubble.clear` says where a card may go. One that is too tall for that is shortened and scrolls inside itself (`Card.shorten`, and `src/ui/roll.ts` for the finger, the wheel, the keys and the arrows). The name over it and what there is to press never move. It is cut off through a line of words, with the shop's arrow (`src/ui/arrow.ts`) at each end that has more. On such a card a finger answers as it lifts, and not if it has moved the card. Hints for somebody new step aside while it is up.
- **As a curtain opens** he says the line of the new era, and only then his goodbye to whoever left with the last one, so that both can be read.
- **Cronies.** `bark`, `meets` and `farewell` in the roster name lines in `src/mechanics/cronies/assets.ts`.
- **Loading.** A moment's clips are fetched when the era in its `from` opens, or at the start without one, and decoded as he says them. One that has not arrived is passed over.
- **A visitor** speaks if `visitors/<id>` has lines.
- **His hands** play the accordion while a clip sounds (`src/ui/accordion.ts`), under whatever face he is making. `audio.voice` says how loud he is, or null, and moves his mouth. Nothing has to start or stop them. A frame added to `trump.png` needs its head in `trump-talk.png`. Then run `node tools/near-hands.mjs`, which makes `trump-near.png`: the same frames with his hands held in front of him, for a phone. He is always drawn at full size.
- **Every clip** is a real recording, trimmed and never spliced. The tests want each one used, and accounted for in a sources file with its exact words, date and link.

## He falls asleep

Left alone for `DOZE.after` seconds, he falls asleep, and the whole game stands still until he is pressed. So nobody comes back from a break to more money than there is to decide about, and time away pays nothing past that moment.

- **One clock.** `idle` in the state is the seconds since the player last did anything. `advance` in `economy.ts` counts it and does nothing at all once `isStill`, which holds everything timed at once: income, buffs, cronies, visitors, stunts, the count. A new mechanic needs no stop of its own.
- **What keeps him awake.** `Session.act` is for whatever the player does, and starts the clock again. `Session.reads` is for opening a story or turning its page: it starts the clock again too, but works while he sleeps and does not wake him. `Session.note` is for bookkeeping, and keeps nobody awake. In a view they are `stage.act`, `stage.reads` and `stage.note`, so choose the right one. While he is asleep `act` refuses everything. Only `click` wakes him.
- **When it does not run.** Never before the first press of a new game, behind the curtain, on the last page, or while a mechanic `shows` something that is only to be watched, such as the count or the pause before an era ends. A tab that was out of sight, or a game that was closed, counts whatever was on the screen.
- **Behind a card** he does not fall asleep, and a card that comes up starts the clock again. After the same time everything stands still until it is answered (`isStill` but not `isAsleep`), and the figure for a second reads zero.
- **How it shows.** The last `DOZE.shows` seconds are frames of his: `NODS` in `naps.ts` says which when. He sleeps in six ways (`NAPS` in `art.ts`), and `Naps` picks the next as he starts to nod off: all six in any order before one comes back. Each has a folder in `public/art/doze` with `trump-doze.png` and, for a phone, `trump-doze-near.png`, in the order of `DOZE_FRAMES`, so a frame is replaced by painting over its cell. Nothing shows the cell `catch`. On a phone his laced or crossed arms have a cell of their own (`FOLDED_ARMS`), because they rest on the news, and how much of him shows above it depends on the phone. `NODDED` and `WAKE` in `trump.ts` say where a crown and the arrow go for each. Asleep, the room goes dark but for a pool of light round him (`dusk.ts`), the music and the news stop, and `wakeSpot` puts WAKE HIM UP clear of his face and hands. There is no gauge.
- **Nothing is over his head.** `tuck` in `lineup.ts` cuts off whatever is below the counter, which is right over his head on a phone. A visitor waits in the dark, and out of sight where it would be over him. The buffs beside his head are away until he wakes.
- **Nothing answers but him and the bar.** `Hush` in `hush.ts` lays an invisible sheet over the game that takes every press, every hover and the wheel, so anything new is dead while he sleeps without a line of its own. `bindKeys` drops every key but the two that wake him and `?`, and `tips.limit` leaves only the bar's tips. `BAR_STAYS_AWAKE` in `scene.ts` is the one switch for whether the bar sleeps too. Three things the sheet cannot do: something that asks where the mouse is by itself must take `stage.hush.mouse`, something that would look pressable must dim (his phone goes dark), and whatever is drawn above `DEPTH.night` is not in the dark.
- **What is there to be read stays.** A story, a moment and a post stay where they are, in the dark like the rest, with their time stopped, and go on from there once he wakes. Over the light round him, his cash, the news and the bar there is no dark, so whatever lies open over those has to be in `stage.dusk.covers`, which `src/mechanics/reading/view.ts` fills every frame: the card that has the floor is in it already. A new card that runs out must stand still while `stage.hush.asleep`, and a listener to the whole screen that closes something must leave it alone then, because the press that wakes him comes past it too. A mouse left lying on a card holds it no longer once he has woken, until it moves. A tooltip or a shop card, which is there only while it is pointed at, goes.
- **What it tells the others.** `{ type: "asleep" }` as he drops off and `{ type: "awake" }` as he is pressed. The first earns Beautiful Blue Eyes.
- **His excuse** is a clip of `woken` in `lines.ts`. To change the rotation, change that list and `sources-dozing.json`.

## His cronies

People are rows in `src/economy/roster`, one file per era, plus a sheet at `public/art/person-<id>.png`: nine frames of 72 by 72, standing, four at work, four in trouble. `src/economy/cronies.ts` has what a row can say and the numbers they all share. Hiring, firing and aging are in `economy.ts`, and the row of people on the screen is `src/ui/lineup.ts`.

- **Places.** `placesIn` says how many can work for him at once: two, then three, then four at most. A save with more people than places keeps those who were hired first, and those who keep theirs for good.
- **One button each** (`lineup.ts`). The gold one hires whoever is considered for an empty place, or raises whoever has it. The one beside it is FIRE (`ENDS` in `tips.ts` has the word for each way to go) or, on an empty place, NEXT, which considers somebody else and is free. The whole place takes the press, not only the button. When a place is too narrow for both, words are shortened and go over the chest, and once somebody has turned FIRE has the whole width.
- **The price** (`personPrice`) is a set amount for each person in each era, in `src/economy/asks.ts`. It does not follow what he makes: some of them are out of reach when an era opens and cheap by its end, and hiring somebody again costs the same as the first time. When an era's prices or paybacks change, these have to be placed again.
- **Strength.** `times` in a job is its full bonus, as the roster has it. Somebody brings `START.share` of that on the first day, and `strengthOf` says what it comes to after so many raises. It is always whole percents, and each raise moves it by one at least, so what the row prints (`percent` in `tips.ts`: INCOME +88%, PRICES -5%, FIRINGS +25%) is exactly what they do. Scaramucci is the one exception: a job with `burst` starts with all of its bonus, goes up in whole times and reads CLICKS X11. Somebody who is not at work is a silhouette with the same words on it (`perkOf` in `lineup.ts`): what hiring them now would give. Every text reads it from there: `{more}` and `{times}` in a `hired` line are filled in by `hiredLine`.
- **Raises** (`RAISE`) are set amounts too, climbing from the first to the last by equal steps. The first `adds` a third or so of what somebody was hired for, and each one after it `then` of what the one before added, up to five times. Somebody keeps their raises until the era is over, also when they leave and are hired again: if they had to be paid for again every time, somebody who buys whatever he can would never have the money for anything else. Four places have no room for a word on the button, so in every era it has only the price: on an empty place it hires, under somebody at work it is a raise. The first one is pointed at (`hint` in `scene.ts`), and pointing at it or holding it says which it is.
- **Who turns up when.** `comes` names, by era, the thing they turn up with. Without it they are on offer from the start. A mechanic says with `owns` whether he has bought something. Each link is something that person really had to do with that thing, and the thing has to come early enough to leave a third of the era. `src/mechanics/cronies/view.ts` introduces them on a card over the map, which stops nothing and needs no press: who they are (`intro`, two lines on a phone, with sources) and what they would bring now. If he ever said something that suits it, `meets` is what he says. Everybody else gets a general line from `cronies/turned-up`, which must fit somebody he has not hired yet. Whoever is hired soon after hears a different one.
- **Jobs** (`Job`): what somebody does, at one fixed strength. `withdraw` clicks, `boost` multiplies income, `cuts` divides prices, `bursts` multiplies what other firings pay. Anybody can have `wakes`, which multiplies how long he stays awake: Mike Lindell halves it and Walt Nauta doubles it.
- **How much they are worth.** Together about a fifth of the game: whoever never hires anybody takes about a third longer, and whoever forgets half of them, or is slow to fill a place, loses about what careless shopping costs. `neglects` and `ignores` in `pnpm simulate` play those two. Keep it that way when a bonus changes: they should be worth having, and he should be able to miss some.
- **Loyalty** runs down over `shelfLife` seconds. Then they turn, and work against him: whatever they multiplied, they divide. He has `SWEAT_SECONDS` to fire them. If he does not, they flip, which takes back all they made him, up to half his cash (`FLIP_LIMIT`). All of these clocks stand still while a decision is open (`isHeld`) and while he sleeps. `sweats` keeps the eleven of Anthony Scaramucci at eleven.
- **Firing** pays `SEVERANCE`: a quarter of what they made him since they were hired, or all of it once they have turned, at any moment until they flip. With more than two places they share the credit. Somebody loyal takes a hold of `FIRE_HOLD_MS`, somebody who has turned takes one press.
- **They come back.** Whoever has gone takes his call again after `AWAY_SECONDS`, which is longer after a flip. `state.gone` is everybody who has gone in this era and how they went the first time.
- **Other ways to go** are `exit`: `promoted` is paid out over a while, `fall` goes to jail for him and leaves everybody else loyal again, `stiffed` works on for nothing until he gives up, `fades` gets weaker and never turns on him. `family` and `elected` never go and cannot be fired, and their `shelfLife` is Infinity: the children, and Mike Pence, who served his whole term. `partings` is for somebody who goes another way in another era.
- **Fired**, somebody takes it in for `LAUNCH_DELAY_MS` and is launched out of the building (`eject` in `lineup.ts`), over everything else on the screen. With LESS MOTION on they go straight up and out, without the somersaults.
- **How they really left** is `left`: the era it was in, one short word for RECEIPTS, how it looks (`jail`, `sink` or `walk`), the telling of it and its sources. It is told, and he says what he said about them, the first time they go in that era and not again. Somebody without one never left. Never guess one.
- **Eras.** `opens` and `leaves` are when they were really around. `moveOn` retires whoever was gone by then and pays what firing them would have, and RECEIPTS says how it ended (`goodbye` in `readings.ts`). Everybody else stays at work.
- **Quotes** are his real words with a date and a source. Somebody he never disowned has none, and `ended` is shown instead. Never make one up.
- **What it tells the others.** `{ type: "mechanic", from: "cronies", what, who, paid }`. Firing (`fire`) and flipping (`flip`) are events of their own as well.

| `what`                           | When                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------- |
| `fired`, `promoted`, `stiffed`   | You got rid of them, and `paid` is what for                                      |
| `flipped`, `jailed`, `collapsed` | They flipped, went to jail for you, or gave up on the check                      |
| `retired`                        | The era ended, and they were not around in the next. `paid` is what they brought |

## The curtain

`enterEra` in `scene.ts` closes it, changes the room, voice and music behind it, and opens it. The game counts as unwatched while it is closed. `src/content/story.ts` has the words on it: a fact, and something he really said about what he has just bought or as the era began (`said`), both with a source. A new game opens on a curtain too. What he said is on a plate of its own under the opening card there (`OPENING`, drawn by `letter.ts`), and not when he comes back to a game, because no curtain falls then. The last page is no curtain and has none.

## Music

`src/audio/music.ts` is the score as data and `src/audio/band.ts` plays it.

Each era has a calm loop, which never stops, and three parts that clicking adds to it: drums, bass and a tune. All four start together and are the same length or a whole fraction of it, so a part is in step whenever it is let in. They load when their era comes and leave memory when it goes. A new era plays `sting-era` first, in the new era's key.

`src/audio/build.ts` decides what is heard, and `BUILD` has its numbers. Every click raises a level, and it falls when they stop. The drums come in on the next beat, the bass and then the tune on a bar line, and they go in the opposite order. The calm loop steps back a little for each, so the whole gets hardly louder. The tempo never changes. While he is asleep there is no music.

`tools/build-music-parts.py` makes the parts, from the chords of each calm loop. The tune answers the calm loop's own: it plays in the bars where that one rests. `late` in `TEMPO` is how far a calm loop's beat falls behind the count, and the parts and layers are placed by it.

Everything here follows the music volume and drops while he talks. A mechanic plays music through `stage.audio`:

- `audio.layer("frenzy", 1)` puts percussion over the era's music, from the next bar line and at the era's tempo. `audio.layer("frenzy", 0)` takes it off. Posting plays it for as long as its frenzy lasts. The first call loads the file even at 0, so call it before you need it.

To replace a calm loop, keep `LOOP_LEAD` seconds of it wrapped round each end of the file. MP3 encoding spoils the first and last few milliseconds, and the wrapped part keeps that out of the join. Then set its tempo, key, length and `late` in `TEMPO`, and give its parts the new chords.

## When nobody can hear it

`src/audio/phone.ts` starts the sound again at any press if the phone has stopped it, and stops it while the page is hidden. It also asks Safari to treat the game as media, which an iPhone's silent switch does not mute. That pauses the player's own music, so it lets go when both of the game's switches are off.

The browser stops the clock of the sound whenever the window is not in front, and the game goes on, often with frames and all. A sound started then would wait for the clock, and all of them would play at once when he comes back. So `audio.play` and `audio.speak` start nothing while the sound is off (`src/audio/hearing.ts`), unless he has just pressed something, which is what brings it back. Play every sound through them. After more than a second of silence, effects and lines that were cut off do not carry on.

A hidden page has no frames, and `Session` makes up for the gap in one tick. `session.slept` is true for that tick. Money that was in the air is gone, and the stunts that ended meanwhile are paid together, or only by the letter if there is one.

## Saves

`src/economy/save.ts` reads and checks the save. A new field in the core state needs a default in the schema. It is in the browser under `tmm2.game`. There is one format. If a saved field changes meaning, raise `SAVE_VERSION`: a save with any other number is not read, is put aside under `tmm2.game.unreadable`, and the game starts over.

Settings belong to the browser and are in `src/settings.ts`.

## Tools

Three commands do what every change to the look, the balance or the words needs. `tools/README.md` has an example of each and says how they work.

- **`pnpm pictures`** brings the game to named scenes at four sizes and lays the pictures out on sheets. With `--against main` it shows before and after, and counts the pixels that differ. A new scene is a few lines in `tools/pictures/scenes.ts`. For one look at one place a browser is enough.
- **`pnpm simulate`** plays whole games as thirteen different players, with today's numbers or a file of changed ones, and prints how long each era takes and what every habit is worth. `player.test.ts` plays with it too.
- **`pnpm copy`** opens the copy desk, a page with every word in the game to read and rewrite, drawn by the game itself at three sizes as you type. `pnpm copy apply <file>` writes what the desk exported into the data and the code. A new field of copy in the data gets a line in `tools/copy/fields.ts`, and for a new string in the code run `pnpm copy find`. `copy.test.ts` fails until both are done.

The scenes read what the game writes on `document.body.dataset`, and so do the browser tests. The players use the functions of `src/playtest/player.ts`. What only they need there is behind `SIMULATED`, which is false in the game, so the build drops it.

## Before a pull request

```sh
pnpm check && pnpm test && pnpm test:browser   # here
pnpm ready                                     # at the root: format and lint
```

## Achievements and statistics

`src/mechanics/achievements` and `src/mechanics/statistics` only listen. Neither pays anything, so neither can move the pacing.

- **Adding an achievement.** Add an entry to `achievements.json` (the name and hint are ours, the fact is true and has a source), a trigger with the same id to `triggers.ts`, a way to earn it to `WAYS` in `model.test.ts`, and a 28 by 28 picture to the "achievements/icons" sheet, in the same place as in the JSON.
- **Triggers.** `when` looks at the state, and `on` hears one event.
- **The notice** is a moment by the trophy, which takes each one out of `fresh` once the view has dated it.
- **What is new** is in `unopened`, and has a red dot until its own story has been open: its picture in the gallery, or MORE on its moment. Opening the gallery reads nothing by itself, so no story is open in it until he presses a picture.
- **The wall** has nine in a row, which leaves no gap with 27 of them. Pick another number in `gallery.ts` if that changes.
- **All time.** `before` in the statistics is the tally when the last run ended, written as he starts over. THIS RUN is everything since.

## Switching eras

For testing, the settings page of an alpha starts any era in `PLAYED`, forward or backward (`src/playtest/switch-eras.ts`).

- **The switch.** `PLAYTEST` in `vite.config.ts` is true while `stage` in `package.json` is "alpha" and the version is 0.x, and it is the only one. When it is false the build leaves out all of it, so ask for it where the thing is used and not through a function. `release.test.ts` builds the game both ways.
- **What he starts with.** `landingIn` has the simulated player who buys well (`SHREWD` in `player.ts`) play every era before it, on a fixed seed, when the button is pressed. It takes a second or two, and it is never out of date. Do not write such a state by hand. A new era needs nothing done here, as long as that player can finish the one before it.
- **What stays his.** Achievements, the best time and whether he has learned to hold come from his own game.
- **His own game** goes to `tmm2.game.own` before the first jump and comes back as it was, having earned nothing meanwhile. A save he loads during a playtest is part of the playtest. If the game leaves alpha while he is in one, his own game comes back by itself.
- **It does not count.** `isPlaytest` is saved with the state (`src/playtest/playtest.ts`) and lasts until he goes back. No achievement is earned and no best time is set, and the last page says so.
