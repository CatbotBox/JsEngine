import {CELLS_SPRITE_PASSES} from "../../../src/backends/cells/2d";
import {PIXELS_SPRITE_PASSES} from "../../../src/backends/pixels/2d";
import {SPRITE_ANIMATION_SYSTEMS} from "../../../src/engine/animation";
import {HostedProjects} from "../../../src/engine/hostedWorlds";
import type {HostedProjectTable} from "../../../src/engine/hostedWorlds";
import {startGame} from "../../../src/engine/project";
import type {StartProject} from "../../../src/engine/project";
import {Color} from "../../../src/engine/rendering";
import type {RenderPassCtor} from "../../../src/engine/rendering";
import {ENGINE_SCHEMAS} from "../../../src/engine/scene";
import {DocsPage} from "../../../docs/generated/resources";
import {PageTexts} from "../../../docs/scripts/text/pageTexts";
import {writeDocs} from "./docsFixture";
import type {FixtureFiles, KeptDocsFixture} from "./docsFixture";
import {runReader} from "./readerRun";
import type {ReaderBackend, ReaderRunOptions} from "./readerRun";
import {WorldRun} from "./worldRun";

export const SHAPES = "examples/shapes";
export const SHAPES_WORLD = `<!-- example: ${SHAPES} -->\n![Shapes](shapes.png)`;
export const START_TINT = Color.hex("#ff8800");
export const OWN_TINT = Color.hex("#0000ff");
export const START_OPACITY = 0.75;
export const OWN_OPACITY = 0.5;
export const FRAME_MS = 100;
export const FRAMES = 4;
export const CLIP_FILE = "sprites/coin.spriteanim.json";

const START_SCENE = "scenes/main.scene.json";
const PREFAB_FILE = "prefabs/lamp.prefab.json";
const IMAGE_FILES = Array.from({length: FRAMES}, (_, frame) => `sprites/coin${frame}.pattern.json`);
const EMPTY_PAGE = "empty";
const SHAPES_PAGE = "shapes";
const PIXEL = {rows: ["#"], palette: [{char: "#", rgb: "#ffffff"}]};
const AT_ORIGIN = {LocalPosition: {xyz: [0, 0, 0]}, LocalToWorld: {}};

interface FixtureEntity {
    readonly id: number;
    readonly name: string;
    readonly components: Readonly<Record<string, unknown>>;
}

function sceneFile(entities: readonly FixtureEntity[]): string {
    return JSON.stringify({format: "jsengine-scene", version: 3, entities: entities.map(entity => ({enabled: true, ...entity}))});
}

function spriteOf(tint: string, opacity: number): Readonly<Record<string, unknown>> {
    return {Sprite: {image: PIXEL, tint, opacity}};
}

const LAMP = {...AT_ORIGIN, ...spriteOf("#ff8800", START_OPACITY)};
const SHADE = {...AT_ORIGIN, Parent: {entity: 1}, ...spriteOf("#ff8800", START_OPACITY)};

export const SHAPES_FILES: FixtureFiles = {
    [`docs/${SHAPES}/jsengine.project.json`]: JSON.stringify({startScene: START_SCENE}),
    [`docs/${SHAPES}/${PREFAB_FILE}`]: sceneFile([{id: 1, name: "lamp", components: LAMP}, {id: 2, name: "shade", components: SHADE}]),
    [`docs/${SHAPES}/${CLIP_FILE}`]: JSON.stringify({
        format: "jsengine-sprite-animation", version: 1, source: {images: IMAGE_FILES},
        clips: [{name: "spin", frames: [0, 1, 2, 3], frameMs: FRAME_MS, loop: "Once"}, {name: "rest", frames: [0], frameMs: FRAME_MS, loop: "Loop"}],
    }),
    ...Object.fromEntries(IMAGE_FILES.map(file => [`docs/${SHAPES}/${file}`, JSON.stringify({format: "jsengine-sprite-pattern", version: 1, ...PIXEL})])),
    [`docs/${SHAPES}/${START_SCENE}`]: sceneFile([
        {id: 1, name: "camera", components: {...AT_ORIGIN, Camera: {}}},
        {id: 2, name: "own lamp", components: {
            ...AT_ORIGIN, ...spriteOf("#0000ff", START_OPACITY),
            PrefabInstance: {sourcePath: PREFAB_FILE, overrides: ["/Sprite.tint", "2/Sprite.opacity"], entities: [{entity: 2, id: 1}, {entity: 3, id: 2}]},
        }},
        {id: 3, name: "own shade", components: {...SHADE, Parent: {entity: 2}, ...spriteOf("#ff8800", OWN_OPACITY)}},
        {id: 4, name: "lamp", components: {...LAMP, PrefabInstance: {sourcePath: PREFAB_FILE, overrides: [], entities: [{entity: 4, id: 1}]}}},
        {id: 5, name: "coin", components: {...LAMP, SpriteAnimator: {animation: {path: CLIP_FILE}, clip: "spin"}}},
    ]),
};

const startShapes: StartProject = (world, {backendSystems = [], ...host} = {}) => startGame(world, {...host, schemas: ENGINE_SCHEMAS, systems: [...backendSystems, ...SPRITE_ANIMATION_SYSTEMS], startScene: START_SCENE});

const PASSES: Readonly<Record<ReaderBackend, readonly RenderPassCtor[]>> = {cells: CELLS_SPRITE_PASSES, pixels: PIXELS_SPRITE_PASSES};

function shapesTable(backend: ReaderBackend): HostedProjectTable {
    return {backend, projects: {[SHAPES]: async () => ({startProject: startShapes, passes: PASSES[backend], backendSystems: [], hostSchemas: []})}};
}

const written: KeptDocsFixture[] = [];

function pageOf(address: string, text: string): DocsPage {
    return Object.assign(new DocsPage(), {address, title: address, text: {text, sourcePath: address}});
}

export async function openShapes(text: string, options: ReaderRunOptions, backend: ReaderBackend = "pixels"): Promise<WorldRun> {
    const fixture = writeDocs(SHAPES_FILES);
    written.push(fixture);
    const pages = [pageOf(EMPTY_PAGE, "# Empty"), pageOf(SHAPES_PAGE, text)];
    const run = new WorldRun(await runReader(backend, {...options, prepare: world => void world.resources.insert(new PageTexts(pages, () => undefined))}));
    run.reading.world.resources.insert(new HostedProjects([SHAPES], {directory: fixture.docsFolder, hostedProjects: shapesTable(backend)}));
    run.open(SHAPES_PAGE);
    await run.seeWorld(0);
    return run;
}

export function removeShapes(): void {
    for (const fixture of written.splice(0)) fixture.remove();
}

export function shapesCode(marker: string, fileAndPart: string, code: unknown): string {
    return `<!-- code: ${SHAPES}/${fileAndPart} live: ${marker} -->\n\`\`\`json\n${JSON.stringify(code, null, 2)}\n\`\`\``;
}

export const LAMP_IN_PREFAB = `${PREFAB_FILE}#/entities/0/components`;
export const LAMP_IN_SCENE = `${START_SCENE}#/entities/3/components`;
export const SPIN_IN_FILE = `${CLIP_FILE}#/clips/0`;
export const LAMP_CODE = LAMP;
export const SPIN_CODE = {name: "spin", frames: [0, 1, 2, 3], frameMs: FRAME_MS, loop: "Once"};
