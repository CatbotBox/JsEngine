import type {FixtureName} from "../art/fixtures";
import type {LandBuilder} from "./landBuilder";

const MAIN_TILES = 7;
const SIDE_TILES = 5;
const TRAIL_TILES = 4;
const GATE_TILES = 12;
const GATE_REACH_TILES = 14;
const GATE_RISE_TILES = 2;
const PILLAR_TILES = 2;
const PILLAR_DOWN_TILES = 4;

type Stops = readonly (readonly [x: number, y: number])[];

const ROADS: readonly (readonly [widthTiles: number, stops: Stops])[] = [
    [MAIN_TILES, [[182, 216], [158, 219], [139, 229], [137, 205], [118, 199], [84, 204]]],
    [MAIN_TILES, [[218, 216], [246, 219], [263, 229], [265, 205], [286, 199], [332, 204]]],
    [MAIN_TILES, [[200, 246], [200, 258], [196, 268], [200, 282], [200, 312]]],
    [MAIN_TILES, [[176, 216], [168, 198], [176, 170], [192, 140], [200, 122], [200, 76]]],
    [MAIN_TILES, [[332, 204], [334, 158], [332, 140], [334, 100]]],
    [SIDE_TILES, [[332, 204], [334, 250], [318, 268], [306, 280], [306, 318]]],
    [SIDE_TILES, [[84, 204], [72, 178], [84, 150], [76, 110], [92, 78], [124, 62]]],
    [SIDE_TILES, [[84, 204], [70, 226], [76, 252], [84, 290], [70, 330], [104, 348], [160, 346]]],
    [SIDE_TILES, [[80, 262], [104, 272], [150, 270], [196, 268], [240, 264], [284, 270], [318, 268]]],
    [SIDE_TILES, [[124, 62], [146, 62], [200, 62], [254, 62], [276, 62], [312, 82], [334, 100]]],
    [TRAIL_TILES, [[72, 178], [44, 146]]],
    [TRAIL_TILES, [[70, 226], [38, 250]]],
    [TRAIL_TILES, [[70, 330], [46, 348]]],
    [TRAIL_TILES, [[76, 110], [60, 72]]],
    [TRAIL_TILES, [[334, 100], [344, 66]]],
];

const GATES: readonly (readonly [beam: FixtureName, post: FixtureName, left: number, top: number])[] = [["gateForest", "postForest", 132, 213], ["gateHalls", "postHalls", 258, 213], ["gateHeights", "postHeights", 194, 111], ["gateUnder", "postUnder", 194, 282], ["gateUnder", "postUnder", 300, 284]];

function roadTileIn(land: LandBuilder): (x: number, y: number) => string {
    return (x, y) => {
        const biome = land.biomeAt(x, y);
        return biome === "Halls" ? "plates" : biome === "Underground" ? "underPlates" : "track";
    };
}

export function layRoads(land: LandBuilder): void {
    for (const [widthTiles, stops] of ROADS) land.road(stops, widthTiles, roadTileIn(land));
}

export function raiseBorderGates(land: LandBuilder): void {
    const roadTile = roadTileIn(land), {grid} = land;
    for (const [beam, post, left, top] of GATES) land.around(left + GATE_TILES / 2, top, () => {
        const area = {left, top: top - GATE_RISE_TILES, columns: GATE_TILES, rows: GATE_REACH_TILES};
        grid.each(area, (x, y) => {
            const isWay = x >= left + PILLAR_TILES && x < left + GATE_TILES - PILLAR_TILES;
            if (grid.tileAt(x, y) === "bridge") return;
            if (isWay && (!grid.isOpen(x, y) || land.isRoad(x, y))) grid.put(x, y, roadTile(x, y));
            else grid.clear(x, y);
        });
        for (const x of [left, left + GATE_TILES - PILLAR_TILES]) {
            land.place("pillarFoot", x, top + PILLAR_DOWN_TILES);
            land.hang(post, x, top);
        }
        land.hang(beam, left, top);
        land.keep(area);
    });
}
