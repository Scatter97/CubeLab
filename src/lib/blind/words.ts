import { STANDARD_LETTERS } from './setup'

/**
 * A starting word for every pair of the standard letters, listed for the second
 * letters A to X without the first one. Each word has its two letters in order,
 * so a forgotten pair can be worked out from the word.
 */
const STARTER_WORDS: Readonly<Record<string, string>> = {
  A: 'Abbey, Actor, Adder, Aerial, Afternoon, Agent, Ahoy, Airplane, Ajar, Ark, Alligator, Ambulance, Ant, Avocado, Apple, Aquarium, Arrow, Astronaut, Atlas, Autumn, Avalanche, Award, Axe',
  B: 'Banana, Bacon, Bed, Bee, Buffalo, Bag, Beehive, Bike, Banjo, Book, Ball, Broom, Bone, Boat, Backpack, Bouquet, Bread, Bus, Bat, Bull, Beaver, Bow, Box',
  C: 'Camera, Cube, Candle, Celery, Coffee, Cage, Cheese, Circus, Conjurer, Cake, Clock, Camel, Corn, Coconut, Cup, Croquet, Crab, Castle, Cat, Cucumber, Cave, Cow, Coccyx',
  D: 'Dartboard, Doorbell, Duck, Desk, Daffodil, Dog, Dolphin, Dice, Dojo, Donkey, Doll, Drum, Dinosaur, Donut, Dumpling, Daiquiri, Dragon, Disco, Dentist, Dungeon, Diver, Dwarf, Duplex',
  E: 'Eagle, Elbow, Eclipse, Editor, Elf, Egg, Earth, Einstein, Ejector, Elk, Elephant, Emerald, Engine, Echo, Eyepatch, Equator, Eraser, Espresso, Eiffel Tower, Euro, Elevator, Ewe, Exit',
  F: 'Fairy, Football, Face, Food, Feather, Fog, Fish, Fire, Fjord, Fork, Flag, Film, Fan, Fountain, Flipper, Frequency, Frog, Fossil, Foot, Fudge, Festival, Firework, Fox',
  G: 'Garlic, Goblin, Glacier, Gold, Gecko, Golf, Ghost, Giraffe, Ginger jar, Geek, Glue, Gum, Gnome, Goat, Grape, Grotesque, Grass, Goose, Gate, Guitar, Glove, Gown, Galaxy',
  H: 'Hammer, Hobbit, Hockey, Hand, Helmet, Hoof, Hedgehog, Hippo, High jump, Hook, Hill, Ham, Honey, House, Harp, Headquarters, Hairbrush, Horse, Hat, Hurricane, Hive, Hawk, Hexagon',
  I: 'Iguana, Iceberg, Icicle, Idol, Ice cream, Infant, Igloo, Inhaler, Injection, Ink, Island, Image, Insect, Iron, Imp, Inquisitor, Iris, Ibis, Italy, Icarus, Ivy, Ironworks, Index',
  J: 'Jacket, Jailbird, Juice, Judge, Jeep, Jellyfish, Jug, Jackhammer, Jigsaw, Joker, Jelly, Jam, Jungle, Jockey, Jetpack, Jacquard, Jar, Jeans, Jet, Juggler, Javelin, Jewel, Jukebox',
  K: 'Kayak, Keyboard, Ketchup, Kid, Kettle, Knife, King, Khaki, Kiwi, Killjoy, Koala, Kimono, Knight, Kangaroo, Keeper, Kumquat, Karate, Kiss, Kite, Kung fu, Kevlar, Knitwear, Kickboxer',
  L: 'Ladder, Lobster, Lock, Lid, Lemon, Leaf, Log, Lighthouse, Lion, Logjam, Lake, Limo, Lantern, Lotus, Lamp, Liquid, Laser, Lasso, Letter, Lunch, Lava, Lawnmower, Lynx',
  M: 'Magnet, Marble, Microphone, Medal, Meat, Muffin, Mug, Mouth, Mirror, Major, Monkey, Melon, Moon, Mosquito, Map, Mosque, Mermaid, Mouse, Mitten, Mushroom, Movie, Meow, Matrix',
  N: 'Nail, Notebook, Necklace, Needle, Nest, Nightfall, Nugget, Nuthatch, Nickel, Ninja, Neck, Noodle, Nightmare, North, Napkin, Nine quilts, Nurse, Nose, Net, Nun, Navy, Newspaper, Nexus',
  O: 'Oak, Oboe, Octopus, Orchid, Omelette, Office, Ogre, Ostrich, Oil, Orange juice, Okra, Olive, Omnibus, Onion, Opera, Opaque, Orca, Oasis, Otter, Outlaw, Oven, Owl, Ox',
  P: 'Panda, Paintbrush, Popcorn, Paddle, Penguin, Puffin, Pig, Phone, Pizza, Pajamas, Pumpkin, Pillow, Plum, Piano, Potato, Plaque, Parrot, Pasta, Pirate, Puzzle, Pavement, Pawn, Pixel',
  Q: 'Quail, Quarterback, Quiche, Quad bike, Queen, Quarterfinal, Quagmire, Quench, Quilt, Quick jog, Quack, Quill, Qualm, Quinoa, Quota, Quip, Quarry, Quest, Quartet, Quokka, Quaver, Quick wash, Quixote',
  R: 'Radio, Ribbon, Rice, Road, Reindeer, Roof, Rug, Rhino, Ring, Rajah, Rocket, Ruler, Room, Raven, Robot, Rope, Racquet, Rose, Rat, Ruby, River, Runway, Relax',
  S: 'Salad, Submarine, Scarf, Sand, Seal, Sofa, Sugar, Sheep, Siren, Ski jump, Skateboard, Slide, Smoke, Snake, Soccer, Spider, Squirrel, Syrup, Star, Sun, Silver, Swan, Saxophone',
  T: 'Tarantula, Table, Taco, Toad, Tent, Truffle, Tiger, Thumb, Tile, Trojan, Truck, Tulip, Tomato, Train, Tornado, Tape, Turquoise, Tree, Tissue, Turtle, Television, Tower, Taxi',
  U: 'Urban, Umbrella, Unicorn, Udder, Universe, UFO, Ugly duckling, Urchin, Uniform, Union jack, Ukulele, Uncle, Umpire, Unicycle, Utopia, Upstairs, Unique, Urn, Usher, Utensil, Ultraviolet, Underwater, Unboxing',
  V: 'Vampire, Volleyball, Voice, Video, Vest, Verify, Vinegar, Vehicle, Violin, Velvet jacket, Viking, Village, Vacuum, Van, Volcano, Viper, Vanquish, Virus, Vase, Vault, Vulture, View, Vixen',
  W: 'Walrus, Web, Watch, Wood, Weasel, Waffle, Wig, Whale, Window, Windjammer, Woodpecker, Wolf, Worm, Wagon, Wombat, Whip, White queen, Wrench, Wasp, Water, Walnut, Wave, Wax',
  // Few words begin with X, so these only have to contain it.
  X: 'Exam, Oxbow, Excavator, Exodus, Boxer, Oxford, Oxygen, Exhaust, Exile, Extra jam, Axe kick, Xylophone, Xmas, Xenon, Axolotl, Explorer, Exquisite, X-ray, Axis, Extinguisher, Luxury, X-ray vision, Waxworks',
}

const starterWords = new Map(Object.entries(STARTER_WORDS).flatMap(([first, words]) => {
  const seconds = [...STANDARD_LETTERS].filter((letter) => letter !== first)
  return words.split(', ').map((word, index) => [first + seconds[index]!, word] as const)
}))

type OwnWords = Readonly<Record<string, string>>

/** The person's own word for a pair, or the starting one. Empty for letters outside the standard set. */
export const wordFor = (pair: string, own: OwnWords): string => own[pair] ?? starterWords.get(pair) ?? ''

export const starterWordFor = (pair: string): string => starterWords.get(pair) ?? ''

/** How hard a pair is to remember: own words come first, then pairs without rare letters. */
export function pairCost(pair: string, own: OwnWords): number {
  if (own[pair]) return 0
  return /[QXJ]/.test(pair) || !starterWords.has(pair) ? 3 : 1
}

/** Splits letters into pairs; an odd one out stays alone. */
export function pairsOf(letters: string): string[] {
  const list = [...letters]
  return Array.from({ length: Math.ceil(list.length / 2) }, (_, index) => list.slice(index * 2, index * 2 + 2).join(''))
}

export type TypedMemo =
  | { letters: string }
  /** The first character that is not one of the letters. */
  | { unknown: string }

const plain = (text: string) => text.toLocaleUpperCase('en').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** What a stretch of typed text is: a word with the pairs it can stand for, or anything else as it was typed. */
type TypedPart = { pairs: readonly string[] } | { text: string }

/** The pairs each word stands for. Two pairs may share one, because people choose their own words. */
function pairsByWord(own: OwnWords): Map<string, string[]> {
  const shown = new Map<string, string[]>()
  const replaced = new Map<string, string[]>()
  const add = (words: Map<string, string[]>, word: string, pair: string) => {
    const key = plain(word)
    if (key) words.set(key, [...(words.get(key) ?? []), pair])
  }
  for (const [pair, word] of Object.entries(own)) add(shown, word, pair)
  for (const [pair, word] of starterWords) add(own[pair] ? replaced : shown, word, pair)
  // A starting word still counts after it was replaced, unless it is in use for another pair.
  return new Map([...replaced, ...shown])
}

function partsOf(tokens: readonly string[], own: OwnWords): TypedPart[] {
  const words = pairsByWord(own)
  const longest = Math.max(...[...words.keys()].map((word) => word.split(' ').length))
  const parts: TypedPart[] = []
  for (let start = 0; start < tokens.length;) {
    let length = Math.min(longest, tokens.length - start)
    while (length > 0 && !words.has(tokens.slice(start, start + length).join(' '))) length -= 1
    parts.push(length > 0 ? { pairs: words.get(tokens.slice(start, start + length).join(' '))! } : { text: tokens[start]! })
    start += Math.max(length, 1)
  }
  return parts
}

const tokensOf = (text: string) => plain(text).split(' ').filter(Boolean)

/** Words that stand for several pairs multiply the ways to read a memo, so only this many are followed. */
const MAX_READINGS = 16

/**
 * Reads what a person typed as their memo: letters in any grouping, or their
 * words for the pairs. Returns every way to read it, because "CAT" can be three
 * letters or the word for CT. When there are too many, those with the highest
 * `fit` are kept.
 */
export function readTypedMemo(
  text: string, letters: string, own: OwnWords, fit: (letters: string) => number = () => 0,
): TypedMemo[] {
  const known = new Set(letters)
  const isKnown = (each: string) => [...each].every((letter) => known.has(letter))
  const tokens = tokensOf(text)
  const spelled = tokens.join('')
  const unknown = [...spelled].find((letter) => !known.has(letter))
  const asLetters: TypedMemo = unknown ? { unknown } : { letters: spelled }

  const parts = partsOf(tokens, own)
  if (!parts.some((part) => 'pairs' in part)) return [asLetters]
  const withWords = parts.reduce<string[]>((readings, part) => {
    const next = ('pairs' in part ? part.pairs : [part.text]).filter(isKnown)
    const longer = readings.flatMap((reading) => next.map((each) => reading + each))
    if (longer.length <= MAX_READINGS) return longer
    return longer.map((reading) => ({ reading, fits: fit(reading) }))
      .sort((a, b) => b.fits - a.fits)
      .slice(0, MAX_READINGS)
      .map(({ reading }) => reading)
  }, [''])
    .map((reading) => ({ letters: reading }))
  return unknown && withWords.length ? withWords : [asLetters, ...withWords]
}

/**
 * Reads pairs typed from memory, where some may be wrong: the groups as they
 * were typed, each with the pairs it can stand for, and all letters in a row.
 */
export function readRecall(text: string, own: OwnWords): { groups: (readonly string[])[]; letters: string } {
  const tokens = tokensOf(text)
  return {
    groups: partsOf(tokens, own).flatMap((part) => ('pairs' in part ? [part.pairs] : pairsOf(part.text).map((pair) => [pair]))),
    letters: tokens.join(''),
  }
}
