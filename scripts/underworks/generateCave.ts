import {writeFileSync} from "fs";
import {join} from "path";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../src/engine/scene";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {ROCK_TOP} from "./art/palette";
import {CRANKS, GATE, SPAWN_AREA, caveFromSeed} from "./cave";
import type {TileRectangle} from "./caveGrid";

const SCENE_FILE = join(REPO_ROOT, "demo", "underworks", "scenes", "cave.scene.json");
const CAVE_SEED = 1;
const TILE_UNITS = 4;
const HALF = 0.5;
const SEEN_TILES = 24;
const TILE_BYTES_PER_SNAPSHOT = 2000;
const GROUND_DEPTH = 3;
const MACHINE_DEPTH = 2;
const CAMERA_DEPTH = 0;
const CRANK_RISE_UNITS = 1;
const VIEW_AREA_SQUARE_UNITS = 3600;
const JSON_INDENT_SPACES = 2;
const LANDMARK_PICTURES = ["cog", "boiler"];

type Components = Readonly<Record<string, object>>;

interface SceneEntity {
    readonly name: string;
    readonly components: Components;
}

interface Place {
    readonly x: number;
    readonly y: number;
}

function middleOf({left, top, columns, rows}: TileRectangle): Place {
    return {x: (left + columns * HALF) * TILE_UNITS, y: (top + rows * HALF) * TILE_UNITS};
}

function placed(name: string, {x, y}: Place, depth: number, components: Components): SceneEntity {
    return {name, components: {LocalPosition: {xyz: [x, y, depth]}, LocalToWorld: {}, ...components}};
}

function pictured(name: string, picture: string, place: Place): SceneEntity {
    return placed(name, place, MACHINE_DEPTH, {RenderBounds: {}, Sprite: {image: {path: `sprites/${picture}.png`}, tint: "#ffffff", opacity: 1}});
}

const {grid, landmarks} = caveFromSeed(CAVE_SEED), arrival = middleOf(SPAWN_AREA);
const entities: readonly SceneEntity[] = [
    placed("camera", arrival, CAMERA_DEPTH, {InterpolatedTransform: {}, RenderBounds: {}, Camera: {nearPlaneDistance: 0.1, farPlaneDistance: 100}}),
    placed("cave", {x: 0, y: 0}, GROUND_DEPTH, {TileMap: {tileSet: {path: "assets/caveTiles.asset.json"}, areas: [{column: 0, row: 0, rows: grid.rowTexts()}]}, CaveGround: {}, NetworkTileMap: {mapId: 0, radiusUnits: SEEN_TILES * TILE_UNITS, bytesPerSnapshot: TILE_BYTES_PER_SNAPSHOT}}),
    placed("arrivals", arrival, MACHINE_DEPTH, {ArrivalArea: {halfWidthUnits: SPAWN_AREA.columns * HALF * TILE_UNITS, halfHeightUnits: SPAWN_AREA.rows * HALF * TILE_UNITS}}),
    pictured("gate", "gate", middleOf(GATE)),
    ...CRANKS.map((crank, index) => {
        const {x, y} = middleOf({left: crank.x, top: crank.y, columns: 1, rows: 1});
        return pictured(`crank ${index + 1}`, "crank", {x, y: y - CRANK_RISE_UNITS});
    }),
    ...landmarks.map((landmark, index) => pictured(`landmark ${index + 1}`, LANDMARK_PICTURES[index % LANDMARK_PICTURES.length], middleOf(landmark))),
    {
        name: "joining note",
        components: {
            UiText: {text: "", foreground: "#ffffff", alignX: "center"},
            UiOffset: {x: 0, y: 1, anchorX: 0.5, anchorY: 0},
            UiScale: {scale: 0.75},
            UiLayout: {direction: "column", paddingLeft: 2, paddingTop: 1, paddingRight: 2, paddingBottom: 1},
            UiBox: {background: "#20141a"},
            JoiningNote: {},
        },
    },
];

writeFileSync(SCENE_FILE, JSON.stringify({
    format: SCENE_DOCUMENT_FORMAT,
    version: SCENE_DOCUMENT_VERSION,
    resources: {
        PixelRenderSettings: {backgroundColor: ROCK_TOP, fitAreaSquareUnits: VIEW_AREA_SQUARE_UNITS},
        SpriteCellPassSettings: {maxDepthFade: "Infinity", halfBlockCells: true},
        SpritePixelPassSettings: {maxDepthFade: "Infinity"},
    },
    entities: entities.map(({name, components}, index) => ({id: index + 1, name, enabled: name !== "joining note", components})),
}, null, JSON_INDENT_SPACES) + "\n");
