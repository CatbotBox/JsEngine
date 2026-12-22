import {describe, expect, test} from "../../../engine/testing/harness";
import {finerSpriteImage} from "../../../engine/testing/finerSpriteImage";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {World} from "../../../engine/core/world";
import {Camera} from "../../../engine/rendering/camera";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {LocalPosition, LocalToWorld} from "../../../engine/translation";
import {CellKind, copyCellFrame} from "../cellFrame";
import type {CellFrame} from "../cellFrame";
import type {CellPresenter, CellPresenterSize} from "../cellPresenter";
import {installCellsBackend} from "../cellsBackend";
import {CELLS_SPRITE_PASSES} from "./spriteCellPassSystem";
import {SpriteCellPassSettings} from "./spriteCellPassSettings";

const COLUMNS = 16;
const ROWS = 8;
const SETTLE_STEPS = 2;
const PIXELS_PER_UNIT = 4;

class FrameKeeper implements CellPresenter {
    public lastFrame: CellFrame | undefined;

    public size(): CellPresenterSize {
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
        this.lastFrame = copyCellFrame(frame);
    }
}

function render(image: SpriteImage): CellFrame {
    const presenter = new FrameKeeper();
    const world = new World({platform: new MemoryPlatform()});
    installCellsBackend(world, presenter, CELLS_SPRITE_PASSES);
    world.resources.insert(new SpriteCellPassSettings());
    world.entityManager.createEntity("camera", [new Camera(), new LocalToWorld(), new LocalPosition()]);
    world.entityManager.createEntity("sprite", [new Sprite(image), new LocalToWorld(), new LocalPosition(1, 0, 0)]);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return presenter.lastFrame!;
}

describe("SpriteCellPassSystem", () => {
    test("an image with more pixels per unit covers the same cells as the plain one", () => {
        const plain = SpriteImage.fromPattern(["rgb", "b r", "grb", "rrr"], {r: 0xFF0000, g: 0x00FF00, b: 0x0000FF});
        const frame = render(plain);
        expect(render(finerSpriteImage(plain, PIXELS_PER_UNIT))).toEqual(frame);
        expect([...frame.kind].some(kind => kind !== CellKind.Background)).toBe(true);
    });
});
