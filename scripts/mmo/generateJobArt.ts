import {join} from "path";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {writePicture, writeSheet} from "../shopkeeper/art/sheets";
import {chip, dust, glint, glintRing, pick, pipeIcon, pipePiece, scrapHeaps, scrapIcon, spark, toolRack, wrench} from "./art/jobThings";
import {bridge, pipeBend, pipeCrate, pipeGap, pipeInlet, pipeStraight, pipeTee, pipeValve} from "./art/pipeThings";
import {figureClips} from "./art/diggers";
import {gateMachineClips} from "./art/gateMachine";
import {barBack, barPart, workbench, boots, bootsOn, hammer, jacket, jacketOn, plate, smelter, steelHammer, steelPick, steelWrench} from "./art/gear";
import {PIXELS_PER_UNIT} from "./art/palette";

const SPRITES_FOLDER = join(REPO_ROOT, "demo", "mmo", "sprites");
const FIRST_HEAP = 1;

for (const [name, draw] of Object.entries({pick, wrench, toolRack, pipePiece, pipeIcon, scrapCount: scrapIcon, glint, glintRing, spark, chip, dust, bridge, pipeBend, pipeCrate, pipeGap, pipeInlet, pipeStraight, pipeTee, pipeValve, hammer: () => hammer(), steelHammer, steelPick, steelWrench, plate, jacket, boots, smelter, workbench, barBack, barPart})) writePicture(SPRITES_FOLDER, name, draw(), PIXELS_PER_UNIT);
scrapHeaps().forEach((heap, index) => writePicture(SPRITES_FOLDER, `scrapHeap${index + FIRST_HEAP}`, heap, PIXELS_PER_UNIT));
writeSheet(SPRITES_FOLDER, "jacketOn", figureClips(jacketOn), PIXELS_PER_UNIT);
writeSheet(SPRITES_FOLDER, "bootsOn", figureClips(bootsOn), PIXELS_PER_UNIT);
writeSheet(SPRITES_FOLDER, "gateMachine", gateMachineClips(), PIXELS_PER_UNIT);
