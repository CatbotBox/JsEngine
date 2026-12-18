import {writeAppIconFiles} from "./appIconDrawing";
import type {IconMotif} from "./appIconDrawing";
import {ENGINE_MARK_COLORS, ENGINE_MARK_ROWS} from "../src/engine/project/engineMark";
import {APP_ICON_DIRECTORY} from "../src/toolchain/build/windowBuild";

const ENGINE_MOTIF: IconMotif = {rows: ENGINE_MARK_ROWS, colors: ENGINE_MARK_COLORS};

writeAppIconFiles(ENGINE_MOTIF, APP_ICON_DIRECTORY);
