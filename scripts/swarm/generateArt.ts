import {join} from "path";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {BACKDROPS, SKY_OBJECTS} from "./art/backdrop";
import {BOSSES} from "./art/bosses";
import {EDGE_FADES, edgeFadePicture} from "./art/edgeFades";
import {EFFECTS, SHOCKWAVES} from "./art/effects";
import {ENEMIES} from "./art/enemies";
import type {CreatureArt} from "./art/enemies";
import {paintColors, paintParts} from "./art/painter";
import type {Picture} from "./art/painter";
import {writeSheet} from "./art/sheets";
import type {SheetClip} from "./art/sheets";
import {SHIPS} from "./art/ships";
import {SHOTS} from "./art/shots";
import type {FlatArt} from "./art/shots";

const SPRITES_FOLDER = join(REPO_ROOT, "demo", "swarm", "sprites");
const FIRST_ARGUMENT = 2;
const FULL_TURN = Math.PI * 2;
const ONE_PICTURE = 1;
const TURNING_FRAME_MS = 90;
const EFFECT_CLIPS: Readonly<Record<string, SheetClip>> = {
    explosion: {name: "burst", frameMs: 40, loop: "Once"},
    bigExplosion: {name: "burst", frameMs: 60, loop: "Once"},
    muzzle: {name: "flash", frameMs: 40, loop: "Once"},
    shipHit: {name: "hit", frameMs: 50, loop: "Once"},
    augmentPicked: {name: "burst", frameMs: 52, loop: "Once"},
    magazineFull: {name: "ping", frameMs: 36, loop: "Once"},
    shockwave: {name: "blast", frameMs: 43, loop: "Once"},
    shockwave25: {name: "blast", frameMs: 43, loop: "Once"},
    shockwave35: {name: "blast", frameMs: 43, loop: "Once"},
    shockwave49: {name: "blast", frameMs: 43, loop: "Once"},
};

function sheetRows(headings: number, frames: number, pictureAt: (cycle: number, headingRad: number) => Picture): Picture[][] {
    return Array.from({length: headings}, (_, heading) => Array.from({length: frames}, (_, frame) => pictureAt(frame / frames, heading / headings * FULL_TURN)));
}

function headingClips(headings: number): SheetClip[] {
    return Array.from({length: headings}, (_, heading) => ({name: `heading${heading}`, frameMs: TURNING_FRAME_MS, loop: "Loop"}));
}

function writeCreature({name, sizeUnits, headings, frames, outlineRgb, partsAt}: CreatureArt): void {
    writeSheet(SPRITES_FOLDER, name, sheetRows(headings, frames, (cycle, headingRad) => paintParts(partsAt(cycle), {sizeUnits, headingRad, outlineRgb})), headingClips(headings));
}

function writeFlat(art: FlatArt, clips: readonly SheetClip[]): void {
    const pictureAt = (cycle: number, headingRad: number): Picture => paintColors(art.widthUnits, art.heightUnits, headingRad, art.colorAt(cycle));
    writeSheet(SPRITES_FOLDER, art.name, sheetRows(art.headings, art.frames, pictureAt), clips);
}

const requestedNames = process.argv.slice(FIRST_ARGUMENT);

function requested<T extends {readonly name: string}>(...arts: readonly T[]): readonly T[] {
    return requestedNames.length === 0 ? arts : arts.filter(art => requestedNames.includes(art.name));
}

requested(...ENEMIES, ...SHIPS, ...BOSSES).forEach(writeCreature);
requested(...SHOTS).forEach(art => writeFlat(art, art.headings * art.frames === ONE_PICTURE ? [] : headingClips(art.headings)));
requested(...EFFECTS, ...SHOCKWAVES).forEach(art => writeFlat(art, [EFFECT_CLIPS[art.name] ?? headingClips(1)[0]]));
requested(...BACKDROPS, ...SKY_OBJECTS).forEach(art => writeFlat(art, []));
requested(...EDGE_FADES).forEach(art => writeSheet(SPRITES_FOLDER, art.name, [[edgeFadePicture(art)]], []));
