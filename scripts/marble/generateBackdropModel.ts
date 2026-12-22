import type * as FileSystem from "fs";

const BACKDROP_DIRECTORY = "demo/marble/models/backdrop";
const WORLD_COUNT = 4;
const HALF_WIDTH_UNITS = 55;
const HALF_HEIGHT_UNITS = 24.5;

function backdropObj(name: string): string {
    const corners = [
        [-HALF_WIDTH_UNITS, -HALF_HEIGHT_UNITS],
        [-HALF_WIDTH_UNITS, HALF_HEIGHT_UNITS],
        [HALF_WIDTH_UNITS, HALF_HEIGHT_UNITS],
        [HALF_WIDTH_UNITS, -HALF_HEIGHT_UNITS],
    ];
    return [
        `mtllib ${name}.mtl`,
        "o Backdrop",
        ...corners.map(([x, y]) => `v ${x} ${y} 0`),
        "vt 0 0",
        "vt 0 1",
        "vt 1 1",
        "vt 1 0",
        "vn 0 0 -1",
        "usemtl Picture",
        "f 1/1/1 2/2/1 3/3/1",
        "f 1/1/1 3/3/1 4/4/1",
    ].join("\n") + "\n";
}

const fs = require("fs") as typeof FileSystem;
fs.mkdirSync(BACKDROP_DIRECTORY, {recursive: true});
for (let world = 1; world <= WORLD_COUNT; world++) {
    const name = `world${world}`;
    fs.writeFileSync(`${BACKDROP_DIRECTORY}/${name}.obj`, backdropObj(name));
    fs.writeFileSync(`${BACKDROP_DIRECTORY}/${name}.mtl`, `newmtl Picture\nKd 0 0 0\nKe 1 1 1\nmap_Kd ${name}.jpg\n`);
}
console.log(`wrote ${WORLD_COUNT} backdrop panels to ${BACKDROP_DIRECTORY}`);
