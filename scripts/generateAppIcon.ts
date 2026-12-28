import {writeAppIconFiles} from "./appIconDrawing";
import {cellMotifIcon} from "./cellMotifIcon";
import {ENGINE_MARK_COLORS, ENGINE_MARK_ROWS} from "../src/engine/project/engineMark";
import {APP_ICON_DIRECTORY} from "../src/toolchain/build/windowBuild";

writeAppIconFiles(cellMotifIcon({rows: ENGINE_MARK_ROWS, colors: ENGINE_MARK_COLORS}), APP_ICON_DIRECTORY);
