import Phaser from "phaser";

/** Letters three wide and five tall, for a phone with hardly any screen. Each row is one digit: 4 is its left dot, 2 the middle and 1 the right. */
const LETTERS = new Map(
  Object.entries({
    A: "25755",
    B: "65656",
    C: "34443",
    D: "65556",
    E: "74647",
    F: "74644",
    G: "34553",
    H: "55755",
    I: "44444",
    J: "11152",
    K: "55655",
    L: "44447",
    M: "57755",
    N: "65555",
    O: "25552",
    P: "65644",
    Q: "25563",
    R: "65655",
    S: "34216",
    T: "72222",
    U: "55557",
    V: "55552",
    W: "55775",
    X: "55255",
    Y: "55222",
    Z: "71247",
    0: "75557",
    1: "26227",
    2: "61247",
    3: "61216",
    4: "55711",
    5: "74616",
    6: "34757",
    7: "71222",
    8: "75757",
    9: "75716",
    "!": "22202",
    "?": "61202",
    ".": "00002",
    ",": "00024",
    "'": "22000",
    '"': "55000",
    "-": "00700",
    ":": "02020",
    "/": "11244",
    "(": "12221",
    ")": "42224",
    "&": "25253",
    "#": "57575",
    "@": "25743",
    $: "36236",
    "%": "51245",
    "=": "07070",
    "+": "02720",
    ";": "02024",
    _: "00007",
    "*": "52500",
  }),
);
/** Ones that look the same at this size. */
const ALIKE = new Map(
  Object.entries({
    "’": "'",
    "‘": "'",
    "“": '"',
    "”": '"',
    "–": "-",
    "—": "-",
    "…": ".",
  }),
);
export const SMALL_PRINT = { font: "posting-small-print", size: 4, lead: 6, space: 3 };
interface Shape {
  left: number;
  wide: number;
}

/** From its first dot to its last, so that thin letters take less room. */
function shapeOf(letter: string): Shape {
  const rows = LETTERS.get(letter) ?? "";
  const has = (dot: number): boolean =>
    [0, 1, 2, 3, 4].some((y) => Number(rows[y] ?? 0) & (4 >> dot));
  const dots = [0, 1, 2].filter(has);
  const left = dots[0] ?? 0;
  return { left, wide: (dots.at(-1) ?? 0) - left + 1 };
}
/** How far each letter moves the next one along. */
export const smallAdvance = (letter: string): number =>
  letter === " " ? SMALL_PRINT.space : shapeOf(inCapitals(letter)).wide + 1;

/** What it is in these letters, which are all capitals. */
export const inCapitals = (text: string): string =>
  text.toUpperCase().replaceAll(/[^A-Z0-9\s]/g, (sign) => ALIKE.get(sign) ?? sign);

export function drawSmallPrint(scene: Phaser.Scene): void {
  const { font, size, lead } = SMALL_PRINT;
  if (scene.cache.bitmapFont.exists(font)) {
    return;
  }
  const chars = ` ${[...LETTERS.keys()].join("")}`;
  const sheet = scene.textures.createCanvas(font, chars.length * size, lead)!;
  sheet.context.fillStyle = "#fff";
  for (let i = 0; i < chars.length; i++) {
    const rows = LETTERS.get(chars[i]!) ?? "";
    const { left } = shapeOf(chars[i]!);
    for (let y = 0; y < rows.length; y++) {
      for (let x = 0; x < 3; x++) {
        if (Number(rows[y]) & (4 >> x)) {
          sheet.context.fillRect(i * size + x - left, y, 1, 1);
        }
      }
    }
  }
  sheet.refresh();
  const print = Phaser.GameObjects.RetroFont.Parse(scene, {
    image: font,
    width: size,
    height: lead,
    chars,
    charsPerRow: chars.length,
    "offset.x": 0,
    "offset.y": 0,
    "spacing.x": 0,
    "spacing.y": 0,
    lineSpacing: 0,
  });
  scene.cache.bitmapFont.add(font, print);
  const sample = scene.make.bitmapText({ font }, false);
  for (const [letter, data] of Object.entries(sample.fontData.chars)) {
    Object.assign(data, { xAdvance: smallAdvance(String.fromCodePoint(Number(letter))) });
  }
  sample.destroy();
}
