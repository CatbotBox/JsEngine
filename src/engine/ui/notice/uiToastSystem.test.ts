import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, EntityQuery, World} from "../../core";
import type {Entity} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiRect} from "../node/uiRect";
import {UiText} from "../node/uiText";
import {UiToast} from "./uiToast";
import {UI_TOAST_SYSTEMS} from "./uiToastSystems";
import {builtInUiToastTheme, UiToastTheme} from "./uiToastTheme";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const NO_TIME_MS = 0;
const JUST_BEFORE_MS = 1;
const SHORT_DURATION_MS = 100;
const TWO_VISIBLE = 2;
const HALF = 0.5;
const LINE_BREAK = "\n";
const TRUNCATION_MARK = "...";
const LONG_NOTICE = "The game code did not build: scripts/player.ts(12,5): error TS2322: Type string is not assignable to type number. scripts/enemy.ts(40,9): error TS2339: Property speed does not exist on type Enemy. scripts/hud.ts(3,1): error TS1005: a semicolon is expected here.";

interface ShownToast {
    readonly entity: Entity;
    readonly text: string;
    readonly right: number;
    readonly bottom: number;
    readonly y: number;
}

describe("UiToastSystem (transient notices stacked in the bottom-right corner)", () => {
    let world: World;
    let toasts: EntityQuery<[typeof UiToast, typeof UiText, typeof UiRect]>;

    function elapse(ms: number): void {
        world.step(ms);
        world.step(NO_TIME_MS);
    }

    function shown(): ShownToast[] {
        const found: ShownToast[] = [];
        toasts.stream({read: {text: UiText, rect: UiRect}}, {includeEntity: true}).forEach(({entity, text, rect}) => {
            found.push({entity, text: text.text, right: rect.x + rect.width, bottom: rect.y + rect.height, y: rect.y});
        });
        return found.sort((a, b) => a.y - b.y);
    }

    function texts(): string[] {
        return shown().map(toast => toast.text);
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_TOAST_SYSTEMS]);
        const camera = world.entityManager.createEntity("camera", [new Camera()]);
        Object.assign(world.entityManager.getComponent<ScreenSize>(camera, ScreenSize)!, {x: SCREEN_WIDTH, y: SCREEN_HEIGHT});
        toasts = new EntityQuery(world, [UiToast, UiText, UiRect]);
        world.step();
    });

    test("a toast shows its text in the bottom-right corner inside the theme's margins until its duration passes", () => {
        const theme = builtInUiToastTheme();
        UiToast.show(world, "Saved scenes/main.scene.json");
        elapse(NO_TIME_MS);
        const [toast] = shown();
        expect([toast.text, toast.right, toast.bottom]).toEqual(["Saved scenes/main.scene.json", SCREEN_WIDTH - theme.marginX, SCREEN_HEIGHT - theme.marginY]);
        elapse(theme.durationMs - JUST_BEFORE_MS);
        expect(texts()).toEqual(["Saved scenes/main.scene.json"]);
        elapse(JUST_BEFORE_MS);
        expect(texts()).toEqual([]);
    });

    test("a long notice wraps within the theme's width, stays above the bottom margin and is cut to the theme's lines", () => {
        const theme = builtInUiToastTheme();
        UiToast.show(world, LONG_NOTICE);
        elapse(NO_TIME_MS);
        const [toast] = shown();
        const rect = world.entityManager.getComponent<UiRect>(toast.entity, UiRect)!;
        const lines = toast.text.split(LINE_BREAK);
        expect([rect.width <= theme.maxWidth, toast.bottom, lines.length, lines[lines.length - 1].endsWith(TRUNCATION_MARK)]).toEqual([true, SCREEN_HEIGHT - theme.marginY, theme.maxLines, true]);
    });

    test("newer toasts stack below older ones, and past the theme's limit the oldest goes first", () => {
        world.resources.insert(Object.assign(new UiToastTheme(), {maxVisible: TWO_VISIBLE}));
        UiToast.show(world, "first");
        elapse(NO_TIME_MS);
        UiToast.show(world, "second");
        elapse(NO_TIME_MS);
        expect(texts()).toEqual(["first", "second"]);
        UiToast.show(world, "third");
        UiToast.show(world, "fourth");
        elapse(NO_TIME_MS);
        expect(texts()).toEqual(["third", "fourth"]);
    });

    test("the same text again restarts the newest toast instead of stacking a copy", () => {
        const durationMs = builtInUiToastTheme().durationMs;
        UiToast.show(world, "Nothing to undo");
        elapse(durationMs - SHORT_DURATION_MS);
        UiToast.show(world, "Nothing to undo");
        elapse(SHORT_DURATION_MS);
        expect(texts()).toEqual(["Nothing to undo"]);
    });

    test("a toast's look overrides the theme's duration and text colour, and a click dismisses one early", () => {
        UiToast.show(world, "short", {durationMs: SHORT_DURATION_MS, foreground: TextColor.RED});
        UiToast.show(world, "clicked");
        elapse(NO_TIME_MS);
        const [short, clicked] = shown();
        expect(world.entityManager.getComponent<UiText>(short.entity, UiText)!.foreground).toBe(TextColor.RED);
        const rect = world.entityManager.getComponent<UiRect>(clicked.entity, UiRect)!;
        const x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
        const input = world.resources.getOrCreate(Input);
        input.enqueue({type: "pointerMove", x, y, ...NO_MODIFIERS});
        input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        world.step(NO_TIME_MS);
        input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        elapse(NO_TIME_MS);
        expect(texts()).toEqual(["short"]);
        elapse(SHORT_DURATION_MS);
        expect(texts()).toEqual([]);
    });
});
