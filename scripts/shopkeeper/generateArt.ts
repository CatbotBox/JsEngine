import {join} from "path";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {BOARDS} from "./art/boards";
import {Canvas} from "./art/canvas";
import type {Picture} from "./art/canvas";
import {DAYLIGHT} from "./art/daylight";
import {COIN, CONFETTI, EMOTES, PUFFS} from "./art/effects";
import type {EffectArt} from "./art/effects";
import {DOOR_CLIPS, FITTINGS} from "./art/fittings";
import {GOODS, SWORD} from "./art/goods";
import {FRAME_HEIGHT_PX, FRAME_WIDTH_PX, HEADROOM_PX} from "./art/people/body";
import {CUSTOMERS} from "./art/people/customers";
import type {PersonArt} from "./art/people/customers";
import {CUSTOMER_CLIPS} from "./art/people/customerClips";
import type {PersonClip} from "./art/people/pose";
import {REGULARS} from "./art/people/regulars";
import {SHOPKEEPER, SHOPKEEPER_CLIPS} from "./art/people/shopkeeper";
import {SPECIALS} from "./art/people/specials";
import {ROOM} from "./art/room";
import {mirrored, writePicture, writeSheet} from "./art/sheets";

const SPRITES_FOLDER = join(REPO_ROOT, "demo", "shopkeeper", "sprites");

function writePerson(person: PersonArt, clips: readonly PersonClip[]): void {
    writeSheet(SPRITES_FOLDER, person.name, clips.map(({name, frameMs, mirrored: facesDoor, poses}) => ({
        name, frameMs, loop: "Loop", pictures: poses.map((pose): Picture => {
            const canvas = new Canvas(FRAME_WIDTH_PX, FRAME_HEIGHT_PX, HEADROOM_PX);
            person.draw(canvas, pose);
            canvas.outline();
            return facesDoor ? mirrored(canvas) : canvas;
        }),
    })));
}

function writeEffect({name, clips}: EffectArt): void {
    writeSheet(SPRITES_FOLDER, name, clips.map(clip => ({...clip, pictures: clip.pictures.map(picture => picture())})));
}

for (const customer of [...CUSTOMERS, ...REGULARS, ...SPECIALS]) writePerson(customer, CUSTOMER_CLIPS);
writePerson(SHOPKEEPER, SHOPKEEPER_CLIPS);
writeEffect(EMOTES);
writeEffect(PUFFS);
writeEffect(DOOR_CLIPS);
for (const still of [...GOODS, SWORD, ...FITTINGS, ...ROOM, ...DAYLIGHT, ...BOARDS, COIN, CONFETTI]) writePicture(SPRITES_FOLDER, still.name, still.picture());
