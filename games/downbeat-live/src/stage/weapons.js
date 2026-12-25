import { BufferImageSource, Texture } from 'pixi.js'

export const WEAPON_COLORS = {
  x: 0x120d1f,
  w: 0xfff8db,
  y: 0xffda70,
  o: 0xef8634,
  r: 0xb54430,
  b: 0x70c8ff,
  c: 0xc4faff,
  v: 0x7162da,
  p: 0x453873,
  t: 0x43c7bb,
  g: 0x196982,
  a: 0x9bfff2,
}
export const WEAPONS = {
  shield: {
    q: [
      '...........xxxxx',
      '..........xwwwyx',
      '.........xwwwyyx',
      '........xwwwyyox',
      '.......xwwwyyox.',
      '......xwwwyyox..',
      '..xx.xwwwyyox...',
      '.xyyxwwwyyox....',
      '.xoyywyyoxx.....',
      '..xoyyyox.......',
      '...xowyyyx......',
      '..xryxxoyyx.....',
      '.xryx..xox......',
      'xyox....x.......',
      'xoyx............',
      '.xx.............',
    ],
    w: [
      '......xxxx......',
      '...xxxccccxxx...',
      '.xxcccbvvbcccxx.',
      '.xcbvvbwwbvvbcx.',
      '.xcvvbwwwwbvvcx.',
      '.xcvpbwwwwbpvcx.',
      '.xcvppbwwbppvcx.',
      '.xbvpppbbpppvbx.',
      '.xbvpppbbpppvbx.',
      '..xbvppbbppvbx..',
      '..xbvppbbppvbx..',
      '...xbvpbbpvbx...',
      '....xbvbbvbx....',
      '.....xbvvcx.....',
      '......xbcx......',
      '.......xx.......',
    ],
  },
  mace: {
    q: [
      '...xxxxx........',
      '.xxwwyyyxx......',
      'xwwwyyyyyox.....',
      'xwwyyooooox.....',
      'xwyyowwyoox.....',
      'xyyoowwroox.....',
      'xyyoorrrrox.....',
      'xooooorrrrx.....',
      '.xxoorrroyx.....',
      '...xxxxxxyyx....',
      '........xoyyx...',
      '.........xryyx..',
      '..........xryyx.',
      '...........xryxx',
      '............xyyx',
      '.............xx.',
    ],
    w: [
      '..........xx....',
      '.........xccx...',
      '......xxxcccbx..',
      '......xcbbwwbxxx',
      '......xbvwwwbbcx',
      '....xxbbvwwvbbx.',
      '....xcbbvvvvpbx.',
      '.....xvbpppppbx.',
      '.....xxbvbxxvbx.',
      '....xccxxbx.xx..',
      '...xcbvx.xx.....',
      '..xcbvx.........',
      '.xcbvx..........',
      'xxbvx...........',
      'xccx............',
      '.xx.............',
    ],
  },
}

function texture(rows) {
  const width = rows[0].length, height = rows.length
  const resource = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const c = WEAPON_COLORS[rows[y][x]]
      if (c !== undefined) resource.set([c >> 16, (c >> 8) & 255, c & 255, 255], 4 * (width * y + x))
    }
  return new Texture({
    source: new BufferImageSource({
      resource,
      width,
      height,
      scaleMode: 'nearest',
      format: 'rgba8unorm',
      autoGenerateMipmaps: false,
    }),
  })
}

export function createArmour() {
  return {
    guard: texture(WEAPONS.shield.w),
    plate: texture([
      '....xxx....',
      '.xxxwwwxxx.',
      'xwwwaaaawwx',
      'xatggwggtax',
      'xtggwwwggtx',
      'xtgawwwagtx',
      'xtggawaggtx',
      '.xtggwggtx.',
      '.xatgggtax.',
      '..xatgtax..',
      '...xawax...',
      '....xax....',
      '.....x.....',
    ]),
  }
}

export function createWeaponGlyphs() {
  const kit = (id) => ({ q: texture(WEAPONS[id].q), w: texture(WEAPONS[id].w) })
  const shield = kit('shield'),
    mace = kit('mace')
  return {
    shield,
    mace,
    destroy() {
      for (const glyphs of [shield, mace]) for (const t of Object.values(glyphs)) t.destroy(true)
    },
  }
}
