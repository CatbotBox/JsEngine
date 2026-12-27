import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Camera, Color, NO_COVERED_SCREEN_EDGES, ScreenSafeArea, ScreenSize, TextColor} from "@jsengine/engine/rendering";
import {UiBox, UiLayoutSystem, UiOffset, UiRect, UiSize} from "@jsengine/engine/ui";
import {ArtScale} from "../../art/artScale";
import {UiPlatePlacementSystem} from "./uiPlatePlacementSystem";
import {UiPlates} from "./uiPlates";
import {UiSkinSystem} from "./uiSkinSystem";

const SCREEN_WIDTH = 60;
const SCREEN_ROWS = 20;
const PANEL_WIDTH = 16;
const PANEL_ROWS = 5;
const NOTCH = 6;
const GOLD = Color.hex("#ffc83c");
const PIXELS_PER_UNIT = 8;
const FRAME_MS = 16;
const HALF = 0.5;
const CENTRE_DECIMALS = 6;
const SETTLE_STEPS = 3;
const PANELS = [{anchorX: 0, movedBy: NOTCH}, {anchorX: 0.25, movedBy: NOTCH * HALF}, {anchorX: 0.5, movedBy: 0}, {anchorX: 1, movedBy: 0}];

describe("a plate behind a panel of its own", () => {
    let world: World;

    function centreOf(entity: Entity): readonly [number, number] {
        const rect = world.entityManager.getComponent<UiRect>(entity, UiRect)!;
        return [rect.x + rect.width * HALF, rect.y + rect.height * HALF];
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.resources.getOrCreate(ArtScale).fit(PIXELS_PER_UNIT, FRAME_MS);
        createSystems(world, [UiSkinSystem, UiLayoutSystem, UiPlatePlacementSystem]);
        const entityManager = world.entityManager;
        const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_ROWS;
    });

    for (const {anchorX, movedBy} of PANELS) {
        test(`stays centred on a panel anchored at ${anchorX} beside a notch`, () => {
            const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: PANEL_WIDTH, height: PANEL_ROWS});
            const panel = world.entityManager.createEntity("panel", [Object.assign(new UiOffset(), {anchorX}), size, Object.assign(new UiBox(), {border: "double", borderColor: TextColor.packedRgb(GOLD)})]);
            const settle = (): void => {
                for (let step = 0; step < SETTLE_STEPS; step++) world.step();
            };
            settle();
            const uncovered = centreOf(panel)[0];
            world.resources.getOrCreate(ScreenSafeArea).cover({...NO_COVERED_SCREEN_EDGES, left: NOTCH / SCREEN_WIDTH});
            settle();
            const plate = world.resources.get(UiPlates).of(panel)!.entity, [panelX, panelY] = centreOf(panel), [plateX, plateY] = centreOf(plate);
            expect(panelX - uncovered).toBe(movedBy);
            expect(plateX).toBeCloseTo(panelX, CENTRE_DECIMALS);
            expect(plateY).toBeCloseTo(panelY, CENTRE_DECIMALS);
        });
    }
});
