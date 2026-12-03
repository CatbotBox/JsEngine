import {writeAppIconFiles} from "./appIconDrawing";
import type {IconMotif} from "./appIconDrawing";
import {APP_ICON_DIRECTORY} from "../src/toolchain/build/windowBuild";

const ENGINE_MOTIF: IconMotif = {
    rows: [
        "................",
        "...r........m...",
        "..rrr..yy..mmm..",
        "...r........m...",
        ".......yy.......",
        ".d.....ww.......",
        "......cwwc....d.",
        ".....ccwwcc.....",
        "....cccwwccc....",
        "....cc.oo.cc....",
        ".......ff.......",
        "...m........r...",
        "..mmm......rrr..",
        "...m........r...",
        "......d.........",
        "................",
    ],
    colors: {
        c: [57, 198, 255],
        w: [230, 249, 255],
        y: [255, 224, 102],
        o: [255, 140, 50],
        f: [176, 70, 30],
        r: [255, 77, 106],
        m: [196, 92, 255],
        d: [138, 53, 80],
    },
};

writeAppIconFiles(ENGINE_MOTIF, APP_ICON_DIRECTORY);
