import {join} from "path";
import {LARGEST_ICON_SIZE_PX, PRIMARY_PNG_SIZE_PX, writeAppIconFiles} from "../appIconDrawing";
import {downsampledIcon} from "../downsampledIcon";
import {PROJECT_ICON_FOLDER} from "../../src/toolchain/build/windowBuild";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {swarmIconPicture} from "./swarmIconPicture";

const ICON_FOLDER = join(REPO_ROOT, "demo", "swarm", PROJECT_ICON_FOLDER);

writeAppIconFiles({
    icon: downsampledIcon(() => swarmIconPicture({sizePx: LARGEST_ICON_SIZE_PX, screenPxPerArtPx: 26, fightMoved: {x: 0, y: 0}})),
    maskable: downsampledIcon(() => swarmIconPicture({sizePx: PRIMARY_PNG_SIZE_PX, screenPxPerArtPx: 11, fightMoved: {x: 2, y: -1}})),
}, ICON_FOLDER);
