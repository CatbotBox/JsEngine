import {describe, expect, test} from "../../../engine/testing/harness";
import {finerSpriteImage} from "../../../engine/testing/finerSpriteImage";
import type {Component} from "../../../engine/core";
import {Color} from "../../../engine/rendering/color";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {RenderCameraOverride} from "../../../engine/rendering/renderCameraOverride";
import {TextSprite} from "../../../engine/rendering/textSprite";
import {LocalPosition, LocalToWorld} from "../../../engine/translation";
import {CellKind} from "../cellFrame";
import type {CellFrame} from "../cellFrame";
import {CellScene, screenArea} from "../testing/cellScene";
import {CELLS_SPRITE_PASSES} from "./spriteCellPassSystem";
import {SpriteCellPassSettings} from "./spriteCellPassSettings";
import {CELLS_WORLD_TEXT_PASSES} from "./textSpriteCellPassSystem";

const COLUMNS = 16;
const WITH_WORLD = true;
const WITHOUT_WORLD = false;
const RED = Color.hex("#ff0000");
const QUANTISED_RED = Color.hex("#fc0000");

function signOf(text: string): TextSprite {
    return Object.assign(new TextSprite(), {image: [text]});
}

function drawnCells(frame: CellFrame): number[][] {
    return [...frame.kind.entries()].filter(([, kind]) => kind !== CellKind.Background).map(([cell]) => [cell % COLUMNS, Math.floor(cell / COLUMNS)]);
}

function render(drawn: Component, position: LocalPosition, worldEnabled: boolean = WITH_WORLD): CellFrame {
    const scene = new CellScene(COLUMNS, 8, [], [...CELLS_SPRITE_PASSES, ...CELLS_WORLD_TEXT_PASSES]);
    scene.world.resources.insert(new SpriteCellPassSettings());
    scene.world.resources.insert(Object.assign(new RenderCameraOverride(scene.camera), {worldEnabled}));
    scene.entityManager.createEntity("drawn", [drawn, new LocalToWorld(), position]);
    return scene.settle();
}

describe("the cells world passes", () => {
    test("a sprite is centred on its position, two sprite rows per cell, whatever its pixels per unit", () => {
        const plain = SpriteImage.fromPattern(["rr", "r ", "rr", "rr"], {r: RED});
        const frame = render(new Sprite(plain), new LocalPosition(1, 0, 0));
        expect(drawnCells(frame)).toEqual([[8, 3], [9, 3], [8, 4], [9, 4]]);
        expect(frame.rgb[4 * COLUMNS + 8]).toBe(QUANTISED_RED);
        expect(render(new Sprite(finerSpriteImage(plain, 4)), new LocalPosition(1, 0, 0))).toEqual(frame);
    });

    test("a text sprite is centred on its position", () => {
        const frame = render(signOf("AB"), new LocalPosition(1, 4, 0));
        expect([drawnCells(frame), screenArea(frame, 8, 5, 2, 1)]).toEqual([[[8, 5], [9, 5]], ["AB"]]);
    });

    test("neither draws in a view without the world", () => {
        for (const drawn of [new Sprite(SpriteImage.solid(2, 2, RED)), signOf("AB")]) expect(drawnCells(render(drawn, new LocalPosition(), WITHOUT_WORLD))).toEqual([]);
    });
});
