import {createSystems, System, World} from "../../src/engine/core";
import type {Component, Entity, SystemCtor} from "../../src/engine/core";
import {asFloat32Array, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y} from "../../src/engine/math";
import {PredictedGhost, PredictionCorrectionDrawSystem, PredictionCorrectionRestoreSystem} from "../../src/engine/network";
import {Camera, Color, RenderingSystemGroup, TextColor, TextSprite} from "../../src/engine/rendering";
import {Sprite, SpriteImage} from "../../src/engine/rendering/2d";
import {FieldOfView, Material, RenderMesh} from "../../src/engine/rendering/3d";
import {PointLight} from "../../src/engine/rendering/3d/lighting";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {LocalPosition, LocalToWorld, LocalToWorldSystem} from "../../src/engine/translation";
import {UiLayoutSystem} from "../../src/engine/ui";
import {CELLS_STANDARD_PASSES, installCellsBackend} from "../../src/backends/cells";
import {SpriteCellPassSettings} from "../../src/backends/cells/2d";
import {MeshCellPassSettings} from "../../src/backends/cells/3d";
import {FrameKeeper} from "../../src/backends/cells/testing/frameKeeper";
import {installPixelsBackend, MemoryPixelPresenter, PIXELS_STANDARD_PASSES} from "../../src/backends/pixels";
import {SpritePixelPassSettings} from "../../src/backends/pixels/2d";
import {MeshPixelPassSettings} from "../../src/backends/pixels/3d";
import {GPU_STANDARD_PASSES} from "../../src/backends/gpu/gpuStandardPasses";
import {quad} from "../../src/backends/gpu/testing/gpuTestMeshes";
import {nextTask} from "../../src/backends/gpu/testing/gpuTestWorld";
import {DeterministicRuntime} from "../support/deterministicRuntime";
import {installFakeGpuBackend} from "../support/fakeGpuBackend";
import {expect, finishTest, log, recordConsole} from "../support/integrationReport";

const CELLS = {columns: 40, rows: 20};
const PIXELS = {widthPx: 160, heightPx: 120};
const WHITE_RGB = Color.hex("#ffffff");
const RED_RGB = Color.hex("#ff0000");
const SPRITE_SIDE_PIXELS = 4;
const CAMERA_Z = -6;
const LIGHT_Z = -2;
const LIGHT_RANGE = 5;
const CORRECTION_X = 1;
const CORRECTION_Y = 0.5;
const CORRECTION_Z = 0.5;
const OTHER_SPRITE_Z = 0.25;
const NO_UNITS = 0;
const SETTLE_FRAMES = 3;
const RANDOM_SEED = 7;
const FRAME_MS = 1000 / 60;

type Subject = "sprite" | "text" | "mesh" | "light" | "camera";

enum Placement {
    Simulated,
    Corrected,
    CorrectionInProgress,
}

interface DrawnWorld {
    readonly world: World;
    finishFrame(): void;
    picture(): string;
}

interface DrawnFrame {
    readonly picture: string;
    readonly xAfterFrame: number;
    readonly yAfterFrame: number;
}

const SUBJECTS: readonly Subject[] = ["sprite", "text", "mesh", "light", "camera"];

recordConsole();

class GameInterfaceSystem extends System {
    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    public onUpdate(): void {
    }
}

function finishNothing(): void {
}

function newWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    for (const settings of [new SpriteCellPassSettings(), new MeshCellPassSettings(), new SpritePixelPassSettings(), new MeshPixelPassSettings()]) world.resources.insert(settings);
    createSystems(world, [LocalToWorldSystem, PredictionCorrectionDrawSystem, PredictionCorrectionRestoreSystem]);
    return world;
}

const BACKENDS: Readonly<Record<string, () => DrawnWorld>> = {
    cells: () => {
        const world = newWorld(), keeper = new FrameKeeper(CELLS.columns, CELLS.rows);
        installCellsBackend(world, keeper, CELLS_STANDARD_PASSES);
        return {world, finishFrame: finishNothing, picture: () => JSON.stringify(keeper.lastFrame)};
    },
    pixels: () => {
        const world = newWorld(), presenter = new MemoryPixelPresenter(PIXELS);
        installPixelsBackend(world, presenter, PIXELS_STANDARD_PASSES);
        return {world, finishFrame: finishNothing, picture: () => Buffer.from(presenter.frames[presenter.frames.length - 1].rgba).toString("base64")};
    },
    gpu: () => {
        const world = newWorld(), device = installFakeGpuBackend(world, PIXELS, GPU_STANDARD_PASSES), queue = device.queue;
        const finishFrame = (): void => {
            queue.completeSubmittedWork();
            queue.bufferWrites.length = queue.textureWrites.length = 0;
        };
        return {world, finishFrame, picture: () => JSON.stringify([...queue.bufferWrites, ...queue.textureWrites].map(write => Array.from(write.data as unknown as ArrayLike<number>)))};
    },
};

function text(): TextSprite {
    return Object.assign(new TextSprite(), {foreground: TextColor.GREEN, image: ["ab"]});
}

function placeScene(world: World, subject: Subject): Entity {
    const entities = world.entityManager;
    const place = (name: Subject, z: number, ...components: readonly Component[]): Entity =>
        entities.createEntity(name, [new LocalToWorld(), new LocalPosition(NO_UNITS, NO_UNITS, z), ...(name === subject ? [new PredictedGhost()] : []), ...components]);
    const placed = new Map<Subject, Entity>([["camera", place("camera", CAMERA_Z, new Camera(), new FieldOfView())]]);
    if (subject === "sprite") {
        placed.set("sprite", place("sprite", NO_UNITS, new Sprite(SpriteImage.solid(SPRITE_SIDE_PIXELS, SPRITE_SIDE_PIXELS, WHITE_RGB))));
        entities.createEntity("other sprite", [new LocalToWorld(), new LocalPosition(CORRECTION_X, NO_UNITS, OTHER_SPRITE_Z), new Sprite(SpriteImage.solid(SPRITE_SIDE_PIXELS, SPRITE_SIDE_PIXELS, RED_RGB))]);
    }
    if (subject === "text") placed.set("text", place("text", NO_UNITS, text()));
    if (subject === "mesh" || subject === "light" || subject === "camera") {
        placed.set("mesh", place("mesh", NO_UNITS, new RenderMesh(quad(new Material("lit", WHITE_RGB)))));
        placed.set("light", place("light", LIGHT_Z, new PointLight(LIGHT_RANGE)));
    }
    return placed.get(subject)!;
}

function place(world: World, entity: Entity, placement: Placement): void {
    const entities = world.entityManager;
    if (placement === Placement.CorrectionInProgress) entities.getComponent<PredictedGhost>(entity, PredictedGhost)!.restartCorrection(CORRECTION_X, CORRECTION_Y, CORRECTION_Z);
    if (placement !== Placement.Corrected) return;
    const position = entities.getComponent<LocalPosition>(entity, LocalPosition)!;
    position.x = CORRECTION_X;
    position.y = CORRECTION_Y;
    position.z += CORRECTION_Z;
}

async function drawnFrame(create: () => DrawnWorld, subject: Subject, placement: Placement): Promise<DrawnFrame> {
    const {world, finishFrame, picture} = create();
    createSystems(world, [GameInterfaceSystem]);
    const entity = placeScene(world, subject);
    for (let frame = 0; frame < SETTLE_FRAMES; frame++) {
        world.step(FRAME_MS);
        finishFrame();
        await nextTask();
    }
    place(world, entity, placement);
    world.step(FRAME_MS);
    const matrix = asFloat32Array(world.entityManager.getComponent<LocalToWorld>(entity, LocalToWorld)!.matrix);
    return {picture: picture(), xAfterFrame: matrix[MAT4_TRANSLATION_X], yAfterFrame: matrix[MAT4_TRANSLATION_Y]};
}

async function checkBackend(backend: string, create: () => DrawnWorld): Promise<void> {
    log(`--- ${backend}`);
    for (const subject of SUBJECTS) {
        const simulated = await drawnFrame(create, subject, Placement.Simulated), corrected = await drawnFrame(create, subject, Placement.Corrected);
        const correcting = await drawnFrame(create, subject, Placement.CorrectionInProgress);
        expect(simulated.picture !== corrected.picture, `${backend} ${subject}: the two positions draw differently`);
        expect(correcting.picture === corrected.picture, `${backend} ${subject}: a correction in progress is drawn at the corrected position`);
        expect(correcting.xAfterFrame === NO_UNITS && correcting.yAfterFrame === NO_UNITS, `${backend} ${subject}: the simulated position is back after the frame`);
    }
}

async function main(): Promise<void> {
    new DeterministicRuntime().install(RANDOM_SEED);
    for (const [backend, create] of Object.entries(BACKENDS)) await checkBackend(backend, create);
    finishTest("corrected drawing integration test");
}

void main();
