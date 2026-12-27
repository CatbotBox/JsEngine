import {installCellsBackend} from "../src/backends/cells";
import type {CellFrame, CellPresenter} from "../src/backends/cells";
import {installPixelsBackend, MemoryPixelPresenter} from "../src/backends/pixels";
import {World} from "../src/engine/core";
import {HostedProject} from "../src/engine/hostedWorlds";
import {Vec} from "../src/engine/math";
import {PARTICLE_EFFECT_TYPE_NAME, ParticleEffect, ParticleLayer, ParticleRange} from "../src/engine/particles";
import {Color} from "../src/engine/rendering";
import {SpriteImage} from "../src/engine/rendering/2d";
import {createUnitCubeMesh} from "../src/engine/rendering/3d/meshAssetType";
import type {FieldType, SchemaEntry} from "../src/engine/scene";
import {describe, expect, test} from "../src/engine/testing/harness";
import {MemoryPlatform} from "../src/engine/testing/memoryPlatform";
import {projectStartScene, startProject} from "../src/editor/app/previews/particles/generated/game";
import {generatedCellsSchemas} from "../src/editor/app/previews/particles/generated/schemas.cells";
import {generatedPixelsSchemas} from "../src/editor/app/previews/particles/generated/schemas.pixels";
import {generatedCellsPasses} from "../src/editor/app/previews/particles/generated/systems.cells";
import {generatedPixelsPasses} from "../src/editor/app/previews/particles/generated/systems.pixels";
import {PreviewedEffect} from "../src/editor/app/previews/particles/scripts/previewedEffect";
import type * as Fs from "fs";
import type * as Path from "path";

const fs = require("fs") as typeof Fs;
const path = require("path") as typeof Path;

const PROJECT = path.join(__dirname, "../src/editor/app/previews/particles");
const PROJECT_PATH = "previews/particles";
const TICK_MS = 1000 / 60;
const TICKS = 4;
const LIFETIME_MS = 10_000;
const RED = Color.hex("#fc0000"), GREEN = Color.hex("#00fc00"), BLUE = Color.hex("#0000fc");
const NEAR = -3, LEVEL = 0, FAR = 3.5;
const COLUMNS = 80, ROWS = 20;
const SIZE_PX = {widthPx: 640, heightPx: 320};
const RGB_MASK = 0xFFFFFF;

class LastCells implements CellPresenter {
    public frame: CellFrame | undefined;

    public size() {
        return {columns: COLUMNS, rows: ROWS};
    }

    public onResize() {
        return () => {};
    }

    public start(): void {}

    public stop(): void {}

    public present(frame: CellFrame): void {
        this.frame = frame;
    }
}

interface DrawnWorld {
    readonly hostSchemas: readonly SchemaEntry[];
    readonly colors: () => ReadonlySet<number>;
}

function drawnWithPixels(world: World): DrawnWorld {
    const presenter = new MemoryPixelPresenter(SIZE_PX);
    installPixelsBackend(world, presenter, generatedPixelsPasses);
    return {hostSchemas: generatedPixelsSchemas, colors: () => {
        const {rgba} = presenter.lastFrame!;
        return new Set(Array.from({length: rgba.length / 4}, (_, pixel) => rgba[pixel * 4] << 16 | rgba[pixel * 4 + 1] << 8 | rgba[pixel * 4 + 2]));
    }};
}

function drawnWithCells(world: World): DrawnWorld {
    const presenter = new LastCells();
    installCellsBackend(world, presenter, generatedCellsPasses);
    return {hostSchemas: generatedCellsSchemas, colors: () => new Set([...presenter.frame!.rgb, ...presenter.frame!.rgbTop].map(rgb => rgb & RGB_MASK))};
}

function layerOf(fields: Partial<ParticleLayer>): ParticleLayer {
    return Object.assign(new ParticleLayer(), {lifetimeMs: new ParticleRange(LIFETIME_MS)}, fields);
}

function assetTypesIn(type: FieldType): readonly string[] {
    if (type.kind === "asset") return [type.assetType];
    if (type.kind === "list") return assetTypesIn(type.element);
    return type.kind === "struct" ? type.fields.flatMap(assetTypesIn) : [];
}

async function startedPreview(world: World, hostSchemas: readonly SchemaEntry[]): Promise<HostedProject> {
    return world.resources.insert(new HostedProject(PROJECT_PATH, await startProject(world, {hostSchemas})));
}

function previewWorld(): World {
    return new World({platform: new MemoryPlatform({files: {[projectStartScene!]: fs.readFileSync(path.join(PROJECT, projectStartScene!), "utf8")}})});
}

async function colorsOf(layers: readonly ParticleLayer[], drawnWith: (world: World) => DrawnWorld): Promise<ReadonlySet<number>> {
    const world = previewWorld(), {hostSchemas, colors} = drawnWith(world);
    await startedPreview(world, hostSchemas);
    world.resources.getOrCreate(PreviewedEffect).effect = Object.assign(new ParticleEffect(), {layers});
    for (let tick = 0; tick < TICKS; tick++) world.step(TICK_MS);
    return colors();
}

describe("the project that previews particle effects", () => {
    for (const [backend, drawnWith] of [["pixels", drawnWithPixels], ["cells", drawnWithCells]] as const) {
        test(`draws the pictures of an effect at any depth on ${backend}`, async () => {
            const square = (color: Color, x: number, z: number): ParticleLayer => layerOf({image: SpriteImage.solid(2, 2, color), offsetUnits: Vec.alloc3(x, 0, z)});
            const colors = await colorsOf([square(RED, -4, NEAR), square(GREEN, 0, LEVEL), square(BLUE, 4, FAR)], drawnWith);
            expect([RED, GREEN, BLUE].filter(color => !colors.has(color))).toEqual([]);
        });

        test(`draws the shapes of an effect on ${backend}, lit from one side`, async () => {
            const background = await colorsOf([], drawnWith), colors = await colorsOf([layerOf({mesh: createUnitCubeMesh()})], drawnWith);
            expect([background.size, colors.size > 2]).toEqual([1, true]);
        });
    }

    test("knows every kind of file an effect can name", async () => {
        const {registry} = (await startedPreview(previewWorld(), generatedPixelsSchemas)).game;
        const named = [...new Set(registry.resourceByName(PARTICLE_EFFECT_TYPE_NAME)!.fields.flatMap(assetTypesIn))];
        expect([named.length > 0, named.filter(name => registry.assetType(name) === undefined)]).toEqual([true, []]);
    });
});
