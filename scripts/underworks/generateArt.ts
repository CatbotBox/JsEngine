import {join} from "path";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {writePicture, writeSheet} from "../shopkeeper/art/sheets";
import {DIGGER_SUITS, diggerClips} from "./art/diggers";
import {boiler, cog, crank, gate} from "./art/machines";
import {PIXELS_PER_UNIT} from "./art/palette";
import {refusedRock, tileSheet} from "./art/tiles";

const SPRITES_FOLDER = join(REPO_ROOT, "demo", "underworks", "sprites");
const FIRST_DIGGER = 1;

writePicture(SPRITES_FOLDER, "caveTiles", tileSheet(), PIXELS_PER_UNIT);
writePicture(SPRITES_FOLDER, "refusedRock", refusedRock(), PIXELS_PER_UNIT);
writePicture(SPRITES_FOLDER, "gate", gate(), PIXELS_PER_UNIT);
writePicture(SPRITES_FOLDER, "crank", crank(), PIXELS_PER_UNIT);
writePicture(SPRITES_FOLDER, "cog", cog(), PIXELS_PER_UNIT);
writePicture(SPRITES_FOLDER, "boiler", boiler(), PIXELS_PER_UNIT);
DIGGER_SUITS.forEach((suit, index) => writeSheet(SPRITES_FOLDER, `digger${index + FIRST_DIGGER}`, diggerClips(suit), PIXELS_PER_UNIT));
