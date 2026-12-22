import type * as FileSystem from "fs";
import {PANEL_FRAMES, PICTURE_FRAME, SEEN_HEIGHT} from "./marble/drawings/backdrops/backdropScene";
import type {BackdropScene} from "./marble/drawings/backdrops/backdropScene";
import {ENGINE_ROOM} from "./marble/drawings/backdrops/engineRoom";
import {LAVA_FIELD} from "./marble/drawings/backdrops/lavaField";
import {SKY_GARDEN} from "./marble/drawings/backdrops/skyGarden";
import {WORKSHOP} from "./marble/drawings/backdrops/workshop";
import {chosenStyle} from "./marble/drawings/chosenStyle";
import {drawnPng} from "./marble/drawings/picture";
import type {Frame} from "./marble/drawings/picture";

const BACKDROP_DIRECTORY = "demo/marble/models/backdrop";
const CAMERA_DISTANCE_UNITS = 45;
const CAMERA_FIELD_OF_VIEW_DEGREES = 55;
const DEGREES_PER_HALF_TURN = 180;
const HALF_VIEW_RADIANS = CAMERA_FIELD_OF_VIEW_DEGREES / 2 * Math.PI / DEGREES_PER_HALF_TURN;
const WORLD_UNITS_PER_UNIT = 2 * CAMERA_DISTANCE_UNITS * Math.tan(HALF_VIEW_RADIANS) / SEEN_HEIGHT;
const DECIMALS = 4;
const BRIGHTNESS = 0.8;
const CORNERS_PER_PANEL = 4;
const SCENES: readonly BackdropScene[] = [WORKSHOP, ENGINE_ROOM, SKY_GARDEN, LAVA_FIELD];

function panelCorners({left, top, width, height}: Frame): readonly string[] {
    const centreX = PICTURE_FRAME.left + PICTURE_FRAME.width / 2, centreY = PICTURE_FRAME.top + PICTURE_FRAME.height / 2;
    const corner = (x: number, y: number): string =>
        `v ${((x - centreX) * WORLD_UNITS_PER_UNIT).toFixed(DECIMALS)} ${((centreY - y) * WORLD_UNITS_PER_UNIT).toFixed(DECIMALS)} 0`;
    return [corner(left, top + height), corner(left, top), corner(left + width, top), corner(left + width, top + height)];
}

function panelFaces(panel: number): readonly string[] {
    const corner = (index: number): string => `${panel * CORNERS_PER_PANEL + index}/${index}/1`;
    return [`usemtl Panel${panel}`, `f ${corner(1)} ${corner(2)} ${corner(3)}`, `f ${corner(1)} ${corner(3)} ${corner(4)}`];
}

function backdropObj(name: string): string {
    return [
        `mtllib ${name}.mtl`,
        "o Backdrop",
        ...PANEL_FRAMES.flatMap(panelCorners),
        "vt 0 0",
        "vt 0 1",
        "vt 1 1",
        "vt 1 0",
        "vn 0 0 -1",
        ...PANEL_FRAMES.flatMap((_, panel) => panelFaces(panel)),
    ].join("\n") + "\n";
}

const fs = require("fs") as typeof FileSystem;
const style = chosenStyle();
fs.mkdirSync(BACKDROP_DIRECTORY, {recursive: true});
for (const {name, parts} of SCENES) {
    const materials = PANEL_FRAMES.map((frame, panel) => {
        const image = `${name}Panel${panel}.png`;
        fs.writeFileSync(`${BACKDROP_DIRECTORY}/${image}`, drawnPng(frame, style.backdropPixelsPerUnit, style.samplesAcross, parts));
        return `newmtl Panel${panel}\nKd ${BRIGHTNESS} ${BRIGHTNESS} ${BRIGHTNESS}\nmap_Kd ${image}\n`;
    });
    fs.writeFileSync(`${BACKDROP_DIRECTORY}/${name}.mtl`, materials.join(""));
    fs.writeFileSync(`${BACKDROP_DIRECTORY}/${name}.obj`, backdropObj(name));
}
console.log(`wrote ${SCENES.length} backdrops of ${PANEL_FRAMES.length} panels to ${BACKDROP_DIRECTORY}`);
