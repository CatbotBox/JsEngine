import {join} from "path";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {writePicture} from "../shopkeeper/art/sheets";
import {chip, dust, glint, glintRing, pick, pipeIcon, pipePiece, scrapHeaps, scrapIcon, spark, toolRack, wrench} from "./art/jobThings";
import {bridge, pipeBend, pipeCrate, pipeGap, pipeInlet, pipeStraight, pipeTee, pipeValve} from "./art/pipeThings";
import {PIXELS_PER_UNIT} from "./art/palette";

const SPRITES_FOLDER = join(REPO_ROOT, "demo", "underworks", "sprites");
const FIRST_HEAP = 1;

for (const [name, draw] of Object.entries({pick, wrench, toolRack, pipePiece, pipeIcon, scrapCount: scrapIcon, glint, glintRing, spark, chip, dust, bridge, pipeBend, pipeCrate, pipeGap, pipeInlet, pipeStraight, pipeTee, pipeValve})) writePicture(SPRITES_FOLDER, name, draw(), PIXELS_PER_UNIT);
scrapHeaps().forEach((heap, index) => writePicture(SPRITES_FOLDER, `scrapHeap${index + FIRST_HEAP}`, heap, PIXELS_PER_UNIT));
