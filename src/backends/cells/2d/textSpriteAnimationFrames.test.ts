import {describe, expect, test} from "../../../engine/testing/harness";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {World} from "../../../engine/core/world";
import {createSystems} from "../../../engine/core/createSystems";
import {TEXT_ANIMATION_ASSET_TYPE} from "../../../engine/animation/textAnimationAssetType";
import {TEXT_ANIMATION_FILE_FORMAT, TEXT_ANIMATION_FILE_VERSION} from "../../../engine/animation/textAnimationFile";
import {TEXT_SPRITE_ANIMATION_SYSTEMS} from "../../../engine/animation/textSpriteAnimationSystem";
import {TextSpriteAnimator} from "../../../engine/animation/textSpriteAnimator";
import {Camera} from "../../../engine/rendering/camera";
import {TextSprite} from "../../../engine/rendering/textSprite";
import {platformSceneAssetLoader} from "../../../engine/scene/sceneAssets";
import {LocalToWorld} from "../../../engine/translation/localToWorld";
import {CellKind, copyCellFrame} from "../cellFrame";
import type {CellFrame} from "../cellFrame";
import type {CellPresenter} from "../cellPresenter";
import {installCellsBackend} from "../cellsBackend";
import {CELLS_WORLD_TEXT_PASSES} from "./cellsWorldTextPasses";

const COLUMNS = 12;
const ROWS = 6;
const ANIMATION_PATH = "text/walker.textanim.json";
const BLANK = " ";
const SPRITE_LEFT_CELL = 4;
const SPRITE_TOP_CELL = 2;
const FRAMES = [
    ["o_o", "/|\\"],
    ["o-o", "\\|/"],
    ["-o-", "_|_"],
    [">o<", "| |"],
];

class FrameRecorder implements CellPresenter {
    public latest: CellFrame | undefined;

    public size() {
        return {columns: COLUMNS, rows: ROWS};
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: CellFrame): void {
        this.latest = copyCellFrame(frame);
    }
}

function frameRows(frame: CellFrame): string[] {
    const rows: string[] = [];
    for (let y = 0; y < frame.height; y++) {
        let text = "";
        for (let x = 0; x < frame.width; x++) {
            const index = y * frame.width + x;
            text += frame.kind[index] === CellKind.Text ? String.fromCodePoint(frame.glyph[index]) : BLANK;
        }
        rows.push(text);
    }
    return rows;
}

function animationFileText(): string {
    return JSON.stringify({
        format: TEXT_ANIMATION_FILE_FORMAT,
        version: TEXT_ANIMATION_FILE_VERSION,
        frames: FRAMES,
        clips: [
            {name: "walk", frames: [0, 1, 2], frameDurationsMs: [100, 50, 200], loop: "Loop"},
            {name: "bob", frames: [0, 1, 3], frameMs: 40, loop: "PingPong"},
        ],
    });
}

function renderedTicks(clip: string, stepsMs: readonly number[]): string[][] {
    const platform = new MemoryPlatform({files: {[ANIMATION_PATH]: animationFileText()}});
    const animation = TEXT_ANIMATION_ASSET_TYPE.load(ANIMATION_PATH, platformSceneAssetLoader({files: platform.files, inflate: platform.inflate}));
    const world = new World({platform});
    const presenter = new FrameRecorder();
    installCellsBackend(world, presenter, CELLS_WORLD_TEXT_PASSES);
    createSystems(world, TEXT_SPRITE_ANIMATION_SYSTEMS);
    const em = world.entityManager;
    em.createEntity("camera", [new Camera(), new LocalToWorld()]);
    em.createEntity("walker", [new TextSprite(), new LocalToWorld(), new TextSpriteAnimator(animation, clip)]);
    return stepsMs.map(stepMs => {
        world.step(stepMs);
        return frameRows(presenter.latest!);
    });
}

function frameShowing(spriteRows: readonly string[]): string[] {
    const rows = new Array<string>(ROWS).fill(BLANK.repeat(COLUMNS));
    spriteRows.forEach((row, index) => {
        const y = SPRITE_TOP_CELL + index;
        rows[y] = rows[y].slice(0, SPRITE_LEFT_CELL) + row + rows[y].slice(SPRITE_LEFT_CELL + row.length);
    });
    return rows;
}

function framesShowing(frameIndices: readonly number[]): string[][] {
    return frameIndices.map(index => frameShowing(FRAMES[index]));
}

describe("text sprite animation on the cells backend", () => {
    test("a Loop clip with variable frame durations draws each frame's rows at the sprite's cells, tick by tick", () => {
        const stepsMs = [50, 50, 50, 50, 50, 50, 50, 50, 50];
        expect(renderedTicks("walk", stepsMs)).toEqual(framesShowing([0, 1, 2, 2, 2, 2, 0, 0, 1]));
    });

    test("a PingPong clip draws forward then back without repeating its end frames", () => {
        const stepsMs = [20, 20, 40, 40, 40, 40, 40];
        expect(renderedTicks("bob", stepsMs)).toEqual(framesShowing([0, 1, 3, 1, 0, 1, 3]));
    });
});
