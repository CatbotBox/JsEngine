import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {UI_INPUT_SYSTEMS, UiLayout, UiRect, UiSize, UiWorldView} from "@jsengine/engine/ui";
import {FREE_ASPECT} from "../../model/gameViewAspect";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppGameViewFrameSystem} from "./gameViewFrame";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const SETTLE_FRAMES = 3;

interface ShownRect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

describe("EditorAppGameViewFrameSystem (the Game view letterboxed to the chosen aspect)", () => {
    let world: World;
    let view: Entity;

    function settle(): void {
        for (let frame = 0; frame < SETTLE_FRAMES; frame++) world.step();
    }

    function shown(): ShownRect {
        const rect = world.entityManager.getComponent<UiRect>(view, UiRect)!;
        return {x: rect.x, y: rect.y, width: rect.width, height: rect.height};
    }

    function choose(aspect: string): void {
        world.resources.getOrCreate(EditorAppProject).gameViewAspect.setGameViewAspect(aspect);
        settle();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, EditorAppGameViewFrameSystem]);
        const entityManager = world.entityManager;
        const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const frame = entityManager.createEntity("gameViewFrame", [
            Object.assign(new UiLayout(), {direction: "column", justify: "center", align: "center"}),
            Object.assign(new UiSize(), {widthMode: "fill", heightMode: "fill"}),
        ]);
        view = entityManager.createEntity("gameView", [new Parent(frame), Object.assign(new UiSize(), {widthMode: "fill", heightMode: "fill"}), new UiWorldView(), new EditorAppGameView()]);
        settle();
    });

    test("the free aspect fills the panel, as before", () => {
        expect(shown()).toEqual({x: 0, y: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT});
    });

    test("a square aspect in terminal cells, twice as tall as wide, takes twice the columns per row and is centred with bars left and right", () => {
        choose("1:1");
        expect(shown()).toEqual({x: 8, y: 0, width: 24, height: SCREEN_HEIGHT});
    });

    test("a portrait aspect centres a narrow view, and going back to free fills the panel again", () => {
        choose("9:16");
        const portrait = shown();
        expect(portrait).toEqual({x: 14, y: 1, width: 12, height: 10});
        choose(FREE_ASPECT.id);
        expect(shown()).toEqual({x: 0, y: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT});
    });
});
