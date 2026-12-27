import {join} from "path";
import {writeAppIconFiles} from "../appIconDrawing";
import {downsampledIcon} from "../downsampledIcon";
import {PROJECT_ICON_FOLDER} from "../../src/toolchain/build/windowBuild";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {tankIconPicture} from "./tankIconPicture";

const ICON_FOLDER = join(REPO_ROOT, "demo", "tanks", PROJECT_ICON_FOLDER);

writeAppIconFiles({
    icon: downsampledIcon(() => tankIconPicture({unitsAcross: 9.2, middleAheadUnits: 0.85})),
    maskable: downsampledIcon(() => tankIconPicture({unitsAcross: 13, middleAheadUnits: 1.7})),
}, ICON_FOLDER);
