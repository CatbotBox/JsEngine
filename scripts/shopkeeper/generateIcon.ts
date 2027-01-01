import {join} from "path";
import {LARGEST_ICON_SIZE_PX, PRIMARY_PNG_SIZE_PX, writeAppIconFiles} from "../appIconDrawing";
import {downsampledIcon} from "../downsampledIcon";
import {PROJECT_ICON_FOLDER} from "../../src/toolchain/build/projectIcon";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {shopIconPicture} from "./shopIconPicture";

const ICON_FOLDER = join(REPO_ROOT, "demo", "shopkeeper", PROJECT_ICON_FOLDER);

writeAppIconFiles({
    icon: downsampledIcon(() => shopIconPicture({sizePx: LARGEST_ICON_SIZE_PX, screenPxPerArtPx: 32})),
    maskable: downsampledIcon(() => shopIconPicture({sizePx: PRIMARY_PNG_SIZE_PX, screenPxPerArtPx: 12})),
}, ICON_FOLDER);
