import {join} from "path";
import {LARGEST_ICON_SIZE_PX, PRIMARY_PNG_SIZE_PX, writeAppIconFiles} from "../appIconDrawing";
import {downsampledIcon} from "../downsampledIcon";
import {PROJECT_ICON_FOLDER} from "../../src/toolchain/build/windowBuild";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {marbleIconPicture} from "./icon/marbleIconPicture";

const ICON_FOLDER = join(REPO_ROOT, "demo", "marble", PROJECT_ICON_FOLDER);

const ICON_OVERSAMPLING = 1.5;
const MASKABLE_OVERSAMPLING = 2;
const MIDDLE = [0.05, 0.95, 0.12] as const;
const BOARD = {backWallZ: -1.2, leftWallX: -1.3};

writeAppIconFiles({
    icon: downsampledIcon(() => marbleIconPicture({sizePx: LARGEST_ICON_SIZE_PX * ICON_OVERSAMPLING, unitsAcross: 3.05, middle: MIDDLE, board: BOARD})),
    maskable: downsampledIcon(() => marbleIconPicture({sizePx: PRIMARY_PNG_SIZE_PX * MASKABLE_OVERSAMPLING, unitsAcross: 3.6, middle: MIDDLE, board: BOARD})),
}, ICON_FOLDER);
