import {join} from "path";
import {LARGEST_ICON_SIZE_PX, PRIMARY_PNG_SIZE_PX, writeAppIconFiles} from "../appIconDrawing";
import {downsampledIcon} from "../downsampledIcon";
import {PROJECT_ICON_FOLDER} from "../../src/toolchain/build/projectIcon";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {tankIconPicture} from "./tankIconPicture";

const ICON_FOLDER = join(REPO_ROOT, "demo", "tanks", PROJECT_ICON_FOLDER);

writeAppIconFiles({
    icon: downsampledIcon(() => tankIconPicture({sizePx: LARGEST_ICON_SIZE_PX, screenPxPerArtPx: 20, tankBehindMiddleArtPx: 4})),
    maskable: downsampledIcon(() => tankIconPicture({sizePx: PRIMARY_PNG_SIZE_PX, screenPxPerArtPx: 7, tankBehindMiddleArtPx: 7})),
}, ICON_FOLDER);
