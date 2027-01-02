import type {ThingPicture} from "./plants";

const ORGANIC_PX = 1;
const BROKEN_SLAB_PX = 16;
const WHOLE_TILE_PX = 32;
const SOFT = 0.5;
const FIRM = 0.22;
const NO_ROUGHNESS = 0;

interface GroundSpec {
    readonly name: string;
    readonly picture: string;
    readonly patch?: string;
    readonly patchShare?: number;
    readonly face?: string;
    readonly rise?: number;
    readonly slabPx?: number;
    readonly roughness?: number;
}

interface TileSpec {
    readonly tile: string;
    readonly letter: string;
    readonly ground: string;
    readonly solid?: boolean;
    readonly things?: readonly string[];
    readonly clearsTo?: string;
}

const GROUNDS: readonly GroundSpec[] = [
    {name: "mist", picture: "mist", face: "abyssFace", rise: -2, roughness: FIRM},
    {name: "water", picture: "water", face: "bankFace", rise: -1, roughness: FIRM},
    {name: "underFloor", picture: "underFloor", patch: "underFloorWorn", patchShare: 0.45, roughness: SOFT},
    {name: "underPlates", picture: "underPlates", slabPx: BROKEN_SLAB_PX, roughness: 0.7},
    {name: "field", picture: "field", roughness: FIRM},
    {name: "track", picture: "track", patch: "trackWorn", patchShare: 0.45, roughness: SOFT},
    {name: "cinder", picture: "cinder", patch: "cinderRusty", patchShare: 0.42, roughness: SOFT},
    {name: "paving", picture: "paving", patch: "pavingMossy", patchShare: 0.42, slabPx: BROKEN_SLAB_PX, roughness: 0.7},
    {name: "ash", picture: "ash", patch: "ashGlowing", patchShare: 0.4, roughness: 0.7},
    {name: "plates", picture: "plates", patch: "platesRusty", patchShare: 0.45, slabPx: BROKEN_SLAB_PX, roughness: 0.7},
    {name: "heath", picture: "heath", patch: "heather", patchShare: 0.42, roughness: SOFT},
    {name: "forest", picture: "forestFloor", patch: "forestLitter", patchShare: 0.36, roughness: SOFT},
    {name: "meadow", picture: "meadow", patch: "meadowLush", patchShare: 0.45, roughness: SOFT},
    {name: "worksFloor", picture: "worksFloor", patch: "worksFloorWorn", patchShare: 0.45, slabPx: WHOLE_TILE_PX, roughness: NO_ROUGHNESS},
    {name: "bridge", picture: "plates", face: "girderFace", slabPx: WHOLE_TILE_PX, roughness: NO_ROUGHNESS},
    {name: "scrap", picture: "scrap", face: "scrapFace", rise: 1, roughness: SOFT},
    {name: "softRock", picture: "softRock", face: "softRockFace", rise: 1, roughness: SOFT},
    {name: "leaves", picture: "leaves", face: "leavesFace", rise: 1, roughness: 0.55},
    {name: "paleRock", picture: "paleRock", face: "paleRockFace", rise: 2, roughness: FIRM},
    {name: "darkRock", picture: "darkRock", face: "darkRockFace", rise: 2, roughness: FIRM},
    {name: "brick", picture: "brick", face: "brickFace", rise: 3, slabPx: WHOLE_TILE_PX, roughness: NO_ROUGHNESS},
    {name: "steel", picture: "steel", face: "steelFace", rise: 3, slabPx: WHOLE_TILE_PX, roughness: NO_ROUGHNESS},
];

export const LAND_TILES: readonly TileSpec[] = [
    {tile: "meadow", letter: "g", ground: "meadow"},
    {tile: "forestFloor", letter: "f", ground: "forest"},
    {tile: "heath", letter: "h", ground: "heath"},
    {tile: "cinder", letter: "c", ground: "cinder"},
    {tile: "track", letter: "t", ground: "track"},
    {tile: "paving", letter: "p", ground: "paving"},
    {tile: "plates", letter: "=", ground: "plates"},
    {tile: "worksFloor", letter: "_", ground: "worksFloor"},
    {tile: "bridge", letter: "-", ground: "bridge"},
    {tile: "underFloor", letter: "u", ground: "underFloor"},
    {tile: "underPlates", letter: "+", ground: "underPlates"},
    {tile: "ash", letter: "a", ground: "ash"},
    {tile: "warnPost", letter: "!", ground: "ash", solid: true, things: ["warnPost"]},
    {tile: "ashTree", letter: "z", ground: "ash", solid: true, things: ["deadTree", "deadTree", "boulderDark"]},
    {tile: "soil", letter: "s", ground: "field"},
    {tile: "cabbages", letter: "1", ground: "field", things: ["cabbage"]},
    {tile: "wheat", letter: "2", ground: "field", things: ["wheat", "wheatTall"]},
    {tile: "pumpkins", letter: "3", ground: "field", things: ["pumpkin"]},
    {tile: "flowerbed", letter: "4", ground: "meadow", things: ["daisies", "poppies", "buttercups", "pinks", "bluebells"]},
    {tile: "herbs", letter: "5", ground: "forest", things: ["fernWide", "toadstools", "bluebells", "bushBerry"]},
    {tile: "reedbank", letter: "6", ground: "meadow", things: ["reeds", "reedsThin", "tuftTall"]},
    {tile: "water", letter: "W", ground: "water", solid: true},
    {tile: "mist", letter: "X", ground: "mist", solid: true},
    {tile: "thicket", letter: "T", ground: "leaves", solid: true},
    {tile: "paleRock", letter: "R", ground: "paleRock", solid: true},
    {tile: "darkRock", letter: "Q", ground: "darkRock", solid: true},
    {tile: "scrapHeap", letter: "S", ground: "scrap", solid: true, clearsTo: "cinder"},
    {tile: "softRock", letter: "V", ground: "softRock", solid: true, clearsTo: "underFloor"},
    {tile: "brickWall", letter: "H", ground: "brick", solid: true},
    {tile: "steelWall", letter: "M", ground: "steel", solid: true},
    {tile: "meadowTree", letter: "O", ground: "meadow", solid: true, things: ["oakWide", "oakTall", "birch", "oakWide", "amber", "oakTall"]},
    {tile: "orchardTree", letter: "A", ground: "meadow", solid: true, things: ["apple", "apple", "blossom"]},
    {tile: "forestTree", letter: "K", ground: "forest", solid: true, things: ["oakDeep", "oakOld", "oakDeep", "oakOld", "birch", "pine"]},
    {tile: "heathTree", letter: "N", ground: "heath", solid: true, things: ["pine", "pineSmall", "pineSmall"]},
    {tile: "meadowBoulder", letter: "r", ground: "meadow", solid: true, things: ["boulder"]},
    {tile: "forestBoulder", letter: "q", ground: "forest", solid: true, things: ["boulder", "stump"]},
    {tile: "heathBoulder", letter: "b", ground: "heath", solid: true, things: ["boulderPale"]},
    {tile: "underBoulder", letter: "d", ground: "underFloor", solid: true, things: ["boulderDark"]},
    {tile: "meadowBase", letter: "G", ground: "meadow", solid: true, things: ["nothing"]},
    {tile: "forestBase", letter: "F", ground: "forest", solid: true, things: ["nothing"]},
    {tile: "heathBase", letter: "E", ground: "heath", solid: true, things: ["nothing"]},
    {tile: "cinderBase", letter: "C", ground: "cinder", solid: true, things: ["nothing"]},
    {tile: "pavingBase", letter: "P", ground: "paving", solid: true, things: ["nothing"]},
    {tile: "platesBase", letter: "L", ground: "plates", solid: true, things: ["nothing"]},
    {tile: "worksBase", letter: "B", ground: "worksFloor", solid: true, things: ["nothing"]},
    {tile: "underBase", letter: "U", ground: "underFloor", solid: true, things: ["nothing"]},
    {tile: "meadowFlax", letter: "7", ground: "meadow", things: ["flax"]},
    {tile: "forestFlax", letter: "8", ground: "forest", things: ["flaxDeep"]},
    {tile: "heathFlax", letter: "9", ground: "heath", things: ["flaxGold"]},
    {tile: "ancientTree", letter: "Y", ground: "forest", solid: true, things: ["oakAncient"]},
    {tile: "stoneBlocks", letter: "j", ground: "meadow", solid: true, things: ["stoneStack"]},
    {tile: "paleBlocks", letter: "k", ground: "heath", solid: true, things: ["stoneStackPale"]},
    {tile: "heathOre", letter: "n", ground: "heath", solid: true, things: ["oreCopperPale"]},
    {tile: "underOre", letter: "o", ground: "underFloor", solid: true, things: ["oreCopper"]},
    {tile: "underCrystal", letter: "v", ground: "underFloor", solid: true, things: ["oreCrystal"]},
    {tile: "lamp", letter: "l", ground: "paving", solid: true, things: ["lampPost"]},
    {tile: "underLamp", letter: "i", ground: "underFloor", solid: true, things: ["lampGlow"]},
    {tile: "bareMeadow", letter: "m", ground: "meadow", things: ["nothing"]},
];

const SCATTER: readonly {readonly ground: string, readonly things: readonly string[], readonly share: number}[] = [
    {ground: "meadow", things: ["tuft", "tuftTall", "tuft"], share: 0.15},
    {ground: "meadow", things: ["daisies", "buttercups", "daisies", "poppies", "pinks"], share: 0.07},
    {ground: "meadow", things: ["bushRound", "stone", "bushGold"], share: 0.012},
    {ground: "forest", things: ["fern", "fernWide", "tuftDeep", "fern", "tuftDeep"], share: 0.17},
    {ground: "forest", things: ["bluebells", "toadstools", "browncaps", "bluebells", "tuftDeep"], share: 0.04},
    {ground: "forest", things: ["bushDeep", "stoneMossy", "log", "bushAmber", "stump"], share: 0.03},
    {ground: "heath", things: ["tuftDry", "tuftSeed", "heatherTuft", "tuftDry"], share: 0.24},
    {ground: "heath", things: ["stonePale", "stonePale", "bushDeep"], share: 0.025},
    {ground: "cinder", things: ["cogBrass", "scrapRed", "scrapSteel", "cogSteel", "stone", "tuft"], share: 0.075},
    {ground: "ash", things: ["thorns", "stoneDark", "thorns", "scrapRed"], share: 0.15},
    {ground: "track", things: ["tuft", "stone"], share: 0.018},
    {ground: "paving", things: ["tuft"], share: 0.02},
    {ground: "plates", things: ["tuft", "cogBrass"], share: 0.02},
    {ground: "underFloor", things: ["stoneDark", "glowcaps", "cogSteel", "glowcaps"], share: 0.06},
    {ground: "water", things: ["lilies"], share: 0.09},
    {ground: "leaves", things: ["oakDeep", "oakTall", "oakWide"], share: 0.17},
    {ground: "scrap", things: ["cogSteel", "cogBrass", "scrapRed"], share: 0.1},
    {ground: "paleRock", things: ["tuftDry", "pineSmall", "stonePale"], share: 0.1},
];

const VIEW = {
    seenUnits: 60,
    fadeMs: 220,
    lightFadeMs: 9000,
    airReachUnits: 26,
    crownFade: 0.42,
    seenThroughOpacity: 0.85,
    wind: {swayUnits: 0.125, swaysPerSecond: 0.22, gustUnits: 26},
    airs: [
        {grounds: ["meadow", "paving", "field"], effect: {path: "effects/seedFluff.asset.json"}, light: "#fff3b0", lightShare: 0.04},
        {grounds: ["forest"], effect: {path: "effects/blownLeaves.asset.json"}, light: "#06372f", lightShare: 0.13},
        {grounds: ["heath"], effect: {path: "effects/seedFluff.asset.json"}, light: "#b9d2ea", lightShare: 0.1},
        {grounds: ["cinder", "worksFloor"], effect: {path: "effects/soot.asset.json"}, light: "#ff8a4a", lightShare: 0.07},
        {grounds: ["ash"], effect: {path: "effects/embers.asset.json"}, light: "#c01818", lightShare: 0.17},
        {grounds: ["underFloor", "underPlates"], effect: {path: "effects/glowDust.asset.json"}, light: "#160d38", lightShare: 0.26},
    ],
} as const;

function imageOf(nameOrNone: string | undefined): {readonly path: string} | null {
    return nameOrNone === undefined ? null : {path: `sprites/${nameOrNone}.png`};
}

export const LAND_LOOK_TYPES = {
    GroundLook: {name: "string", picture: "asset<spriteImage>?", patch: "asset<spriteImage>?", patchShare: "number", face: "asset<spriteImage>?", rise: "integer", slabPx: "integer", roughness: "number"},
    ThingLook: {name: "string", low: "asset<spriteImage>?", high: "asset<spriteImage>?", footPx: "integer", highFootPx: "integer", spreadPx: "integer", sways: "boolean", stands: "boolean"},
    TileLook: {tile: "string", ground: "string", things: ["string"]},
    ScatterLook: {ground: "string", things: ["string"], share: "number"},
    AirLook: {grounds: ["string"], effect: "asset<ParticleEffect>?", light: "rgb", lightShare: "number"},
    WindLook: {swayUnits: "number", swaysPerSecond: "number", gustUnits: "number"},
} as const;

export const LAND_LOOK_SCHEMA = {beyond: "string", seed: "integer", seenUnits: "number", fadeMs: "number", lightFadeMs: "number", airReachUnits: "number", crownFade: "number", seenThroughOpacity: "number", wind: "WindLook", airs: ["AirLook"], grounds: ["GroundLook"], things: ["ThingLook"], tiles: ["TileLook"], scatter: ["ScatterLook"]} as const;

export function landLookFields(things: readonly ThingPicture[], seed: number): object {
    return {
        beyond: "leaves",
        seed,
        ...VIEW,
        grounds: GROUNDS.map(({name, picture, patch, patchShare = 0, face, rise = 0, slabPx = ORGANIC_PX, roughness = NO_ROUGHNESS}) => ({name, picture: imageOf(picture), patch: imageOf(patch), patchShare, face: imageOf(face), rise, slabPx, roughness})),
        things: [{name: "nothing", low: null, high: null, footPx: 0, highFootPx: 0, spreadPx: 0, sways: false, stands: false}, ...things.map(({name, low, high, footPx, highFootPx = 0, spreadPx, sways = false, stands = false}) => ({name, low: imageOf(low === undefined ? undefined : `${name}Low`), high: imageOf(high === undefined ? undefined : `${name}High`), footPx, highFootPx, spreadPx, sways, stands}))],
        tiles: LAND_TILES.map(({tile, ground, things: shown = []}) => ({tile, ground, things: shown})),
        scatter: SCATTER,
    };
}

export function groundPictureOf(ground: string): string {
    return GROUNDS.find(({name}) => name === ground)!.picture;
}
