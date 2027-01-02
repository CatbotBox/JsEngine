import {mkdirSync, writeFileSync} from "fs";
import {join} from "path";
import {crownDepthAt, LandDepths} from "../../demo/underworks/scripts/land/landDepths";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../src/engine/scene";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {airEffects} from "./art/airEffects";
import {FIXTURES, MOVING_ON, picturePlaceOf, SMOKE_ON, splitRowOf} from "./art/fixtures";
import type {Fixture, FixtureName} from "./art/fixtures";
import {PIXELS_PER_UNIT, TILE_PX} from "./art/palette";
import {CRANKS, GATE, landFromSeed, SPAWN_AREA} from "./land/land";
import type {PlacedFixture} from "./land/landBuilder";
import type {TileRectangle} from "./land/landGrid";

const PROJECT = join(REPO_ROOT, "demo", "underworks");
const LAND_SEED = 1;
const LAND_TILES_ACROSS = 400;
const TILE_UNITS = TILE_PX / PIXELS_PER_UNIT;
const HALF = 0.5;
const MACHINE_DEPTH = 2;
const CAMERA_DEPTH = 0;
const AIR_DEPTH = 0.4;
const SMOKE_DEPTH = 0.45;
const ONE_BEHIND = 0.001;
const VIEW_AREA_SQUARE_UNITS = 5184;
const JSON_INDENT_SPACES = 2;
const SKY_RGB = "#25543a";
const ROOF_FADE = 0;
const FIXTURE_FADE = 0.45;
const GATE_FADE = 0.75;
const BORDER_GATES: readonly FixtureName[] = ["gateForest", "gateHalls", "gateHeights", "gateUnder"];
const SPAWN_CRANK: FixtureName = "crank";
const ROOF_TRIMS: readonly FixtureName[] = ["roofEdge", "doorway"];
const NEVER_FADING: readonly FixtureName[] = ["railAcrossNear", "gateFront", "steelRoofA", "steelRoofB", "postForest", "postHalls", "postHeights", "postUnder"];
const SEEN_TILES = 24;
const TILE_BYTES_PER_SNAPSHOT = 2000;

type Components = Readonly<Record<string, object>>;

interface SceneEntity {
    readonly name: string;
    readonly components: Components;
}

interface Spot {
    readonly x: number;
    readonly y: number;
}

const pictures = new Map<FixtureName, Fixture>();

function fixtureOf(name: FixtureName): Fixture {
    let fixture = pictures.get(name);
    if (fixture === undefined) pictures.set(name, fixture = FIXTURES[name]());
    return fixture;
}

function middleOf({left, top, columns, rows}: TileRectangle): Spot {
    return {x: (left + columns * HALF) * TILE_UNITS, y: (top + rows * HALF) * TILE_UNITS};
}

function halfSizes({columns, rows}: TileRectangle): {readonly halfWidthUnits: number, readonly halfHeightUnits: number} {
    return {halfWidthUnits: columns * HALF * TILE_UNITS, halfHeightUnits: rows * HALF * TILE_UNITS};
}

function placed(name: string, {x, y}: Spot, depth: number, components: Components): SceneEntity {
    return {name, components: {LocalPosition: {xyz: [x, y, Math.round(depth * 10_000) / 10_000]}, LocalToWorld: {}, ...components}};
}

function pictured(picture: string, opacity = 1): Components {
    return {RenderBounds: {}, Sprite: {image: {path: `sprites/${picture}.png`}, tint: "#ffffff", opacity}};
}

function overheadOf(name: FixtureName, {roof}: PlacedFixture, middle: Spot, halfWidthUnits: number, halfHeightUnits: number): Components {
    if (NEVER_FADING.includes(name)) return {};
    const centre = roof === undefined ? middle : middleOf(roof), half = roof === undefined ? {halfWidthUnits, halfHeightUnits} : halfSizes(roof);
    return {Overhead: {centreX: centre.x, centreY: centre.y, ...half, fadedOpacity: BORDER_GATES.includes(name) ? GATE_FADE : roof === undefined ? FIXTURE_FADE : ROOF_FADE, forAnyone: roof === undefined}};
}

function depthOf({name, roof}: PlacedFixture, footYUnits: number): number {
    if (BORDER_GATES.includes(name)) return LandDepths.RoofTrim;
    return ROOF_TRIMS.includes(name) ? LandDepths.RoofTrim : roof === undefined ? crownDepthAt(footYUnits) : LandDepths.Roof;
}

function fixtureEntities(placedFixture: PlacedFixture, index: number): SceneEntity[] {
    const {name, left, top} = placedFixture, fixture = fixtureOf(name), {picture, rows} = fixture, {leftPx, topPx} = picturePlaceOf(fixture, left, top), split = splitRowOf(fixture), entities: SceneEntity[] = [], title = name === SPAWN_CRANK || name === "gate" ? name : `${name} ${index}`;
    const middleAt = (fromPx: number, toPx: number): Spot => ({x: (leftPx + picture.widthPx * HALF) / PIXELS_PER_UNIT, y: (topPx + (fromPx + toPx) * HALF) / PIXELS_PER_UNIT}), depth = depthOf(placedFixture, (top + rows) * TILE_UNITS);
    if (split < picture.heightPx) entities.push(placed(title, middleAt(split, picture.heightPx), MACHINE_DEPTH, pictured(name)));
    if (split > 0) {
        const middle = middleAt(0, split);
        entities.push(placed(`${title} top`, middle, depth, {...pictured(`${name}Top`), ...overheadOf(name, placedFixture, middle, picture.widthPx * HALF / PIXELS_PER_UNIT, split * HALF / PIXELS_PER_UNIT)}));
    }
    const moving = MOVING_ON[name], smoke = SMOKE_ON[name], spotOf = ({xPx, yPx}: {readonly xPx: number, readonly yPx: number}): Spot => ({x: (leftPx + xPx) / PIXELS_PER_UNIT, y: (topPx + yPx) / PIXELS_PER_UNIT});
    if (moving !== undefined) entities.push(placed(`${title} turning`, spotOf(moving), depth - ONE_BEHIND, {RenderBounds: {}, Sprite: {tint: "#ffffff", opacity: 1}, SpriteAnimator: {animation: {path: `sprites/${moving.moving}.spriteanim.json`}, clip: "turn", speed: 1, playing: true}}));
    if (smoke !== undefined) entities.push(placed(`${title} ${smoke.effect}`, spotOf(smoke), SMOKE_DEPTH, {ParticleEmitter: {effect: {path: `effects/${smoke.effect}.asset.json`}, playing: true, followed: false}}));
    return entities;
}

const {grid, fixtures, areas, townShift} = landFromSeed(LAND_SEED, LAND_TILES_ACROSS), inTown = <Shape extends {readonly left: number, readonly top: number}>(shape: Shape): Shape => ({...shape, left: shape.left + townShift.x, top: shape.top + townShift.y}), arrival = middleOf(inTown(SPAWN_AREA));
const entities: readonly SceneEntity[] = [
    placed("camera", arrival, CAMERA_DEPTH, {InterpolatedTransform: {}, RenderBounds: {}, Camera: {nearPlaneDistance: 0.1, farPlaneDistance: 100}}),
    placed("land", {x: 0, y: 0}, LandDepths.Land, {TileMap: {tileSet: {path: "assets/landTiles.asset.json"}, areas: [{column: 0, row: 0, rows: grid.rowTexts()}]}, LandGround: {}, NetworkTileMap: {mapId: 0, radiusUnits: SEEN_TILES * TILE_UNITS, bytesPerSnapshot: TILE_BYTES_PER_SNAPSHOT}}),
    placed("arrivals", arrival, MACHINE_DEPTH, {ArrivalArea: halfSizes(SPAWN_AREA)}),
    placed("air", arrival, AIR_DEPTH, {ParticleEmitter: {playing: true, followed: false}, ...pictured("air", 0), DriftingAir: {}}),
    ...fixtures.flatMap(fixtureEntities),
    ...areas.map(area => placed(area.name, middleOf(area), MACHINE_DEPTH, {LandArea: {
        title: area.name, kind: area.kind, biome: area.biome, danger: area.danger, work: area.work, ...halfSizes(area),
        resources: area.resources.map(({kind, tier, x, y, radius}) => ({kind, tier, x: (x + HALF) * TILE_UNITS, y: (y + HALF) * TILE_UNITS, radiusUnits: radius * TILE_UNITS})),
    }})),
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

if (fixtures.filter(({name}) => name === SPAWN_CRANK).length !== CRANKS.length || !fixtures.some(({name, left, top}) => name === "gate" && left === inTown(GATE).left && top === inTown(GATE).top)) throw new Error("the land lost its gate or a crank");
writeFileSync(join(PROJECT, "scenes", "land.scene.json"), JSON.stringify({
    format: SCENE_DOCUMENT_FORMAT,
    version: SCENE_DOCUMENT_VERSION,
    resources: {
        PixelRenderSettings: {backgroundColor: SKY_RGB, fitAreaSquareUnits: VIEW_AREA_SQUARE_UNITS},
        SpriteCellPassSettings: {maxDepthFade: "Infinity", halfBlockCells: true},
        SpritePixelPassSettings: {maxDepthFade: "Infinity"},
    },
    entities: entities.map(({name, components}, index) => ({id: index + 1, name, enabled: name !== "joining note", components})),
}, null, JSON_INDENT_SPACES) + "\n");
mkdirSync(join(PROJECT, "effects"), {recursive: true});
for (const [name, effect] of Object.entries(airEffects())) writeFileSync(join(PROJECT, "effects", name), JSON.stringify(effect, null, JSON_INDENT_SPACES) + "\n");
