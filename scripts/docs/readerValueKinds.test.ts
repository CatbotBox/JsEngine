import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {LoopMode, SpriteAnimator} from "../../src/engine/animation";
import {Key} from "../../src/engine/input";
import {Sprite} from "../../src/engine/rendering/2d";
import {Color, TextColor} from "../../src/engine/rendering";
import {childEntitiesOf} from "../../src/engine/scene";
import {LocalPosition, LocalToWorld} from "../../src/engine/translation";
import {UiBox, UiTextField} from "../../src/engine/ui";
import {UiRichText} from "../../src/engine/ui/richText";
import {WorldAction} from "../../docs/scripts/live/components";
import type {LiveKey} from "../../docs/scripts/live/liveKey";
import {ENABLED_ENTITIES} from "../../docs/scripts/live/sceneView";
import {stopExampleWorlds} from "./exampleRun";
import type {ReaderRunOptions} from "./testing/readerRun";
import {
    FRAME_MS, FRAMES, LAMP_CODE, LAMP_IN_PREFAB, LAMP_IN_SCENE, openShapes, OWN_OPACITY, OWN_TINT, removeShapes, shapesCode, SHAPES_WORLD, SPIN_CODE, SPIN_IN_FILE, START_TINT,
} from "./testing/shapesProject";
import type {WorldRun} from "./testing/worldRun";

afterEach(() => {
    stopExampleWorlds();
    removeShapes();
});

const WIDE: ReaderRunOptions = {columns: 120, rows: 45};
const SHAPES = 0;
const TICKS_OF_A_PAUSE = 50;
const TICKS_TO_END = 40;
const RUN_TIMEOUT_MS = 60_000;
const TINTS_IN_SCENE = `# Shapes\n\n${SHAPES_WORLD}\n\n${shapesCode("Sprite.tint", LAMP_IN_SCENE, LAMP_CODE)}\n\nOrange is \`#ff8800\`<!-- live: Sprite.tint -->.`;
const LAMPS = `# Shapes\n\n${SHAPES_WORLD}\n\nLamps are \`#ff8800\`<!-- live: Sprite.tint -->.\n\n${shapesCode("Sprite.tint Sprite.opacity", LAMP_IN_PREFAB, LAMP_CODE)}`;
const CLIP = `# Shapes\n\n${SHAPES_WORLD}\n\n${shapesCode("SpriteAnimationClip.frameMs>=1 SpriteAnimationClip.loop", SPIN_IN_FILE, SPIN_CODE)}\n\nEach takes \`100\`<!-- live: SpriteAnimationClip.frameMs>=1 -->.`;

function textOf({role}: LiveKey): string {
    return role.kind === "value" ? role.value.text : role.text;
}

function tintsOf(run: WorldRun): readonly unknown[] {
    return run.valuesOf(SHAPES, "Sprite", "tint");
}

function animatorOf(run: WorldRun): SpriteAnimator {
    const [coin] = run.view(SHAPES).entitiesWith("SpriteAnimator", ENABLED_ENTITIES);
    return run.child(SHAPES).entityManager.getComponent<SpriteAnimator>(coin, SpriteAnimator)!;
}

async function typeInto(run: WorldRun, {face}: LiveKey, text: string): Promise<void> {
    await run.see(face);
    run.reading.click(face);
    run.reading.press(Key.A, {ctrl: true});
    run.reading.type(text);
    await run.run(1);
}

function spritesByName(run: WorldRun): Readonly<Record<string, readonly number[]>> {
    const {entityManager} = run.child(SHAPES);
    return Object.fromEntries(run.view(SHAPES).entitiesWith("Sprite", ENABLED_ENTITIES).map(entity => {
        const {tint, opacity} = entityManager.getComponent<Sprite>(entity, Sprite)!;
        return [entityManager.nameOf(entity), [tint, opacity]];
    }));
}

describe("a colour", () => {
    test("is typed, shows on its own ground, goes back with Escape and returns to its start when emptied", async () => {
        const run = await openShapes(TINTS_IN_SCENE, WIDE), [code, sentence] = run.keys("Sprite.tint");
        expect([textOf(code), textOf(sentence)]).toEqual(["#ff8800", "#ff8800"]);
        const before = tintsOf(run), field = run.reading.component(code.face, UiTextField);
        await typeInto(run, code, "00C0f");
        await run.run(TICKS_OF_A_PAUSE);
        expect(textOf(code)).toBe("#ff8800");
        run.reading.type("0");
        await run.run(TICKS_OF_A_PAUSE);
        expect([textOf(code), textOf(sentence), field.text]).toEqual(["#00c0f0", "#00c0f0", "00C0f0"]);
        expect(new Set(tintsOf(run))).toEqual(new Set([Color.hex("#00c0f0")]));
        expect([code, sentence].map(({face}) => run.reading.component(face, UiBox).background)).toEqual([TextColor.hex("#00c0f0"), TextColor.hex("#00c0f0")]);
        await run.press(Key.Escape);
        expect([textOf(code), tintsOf(run)]).toEqual(["#ff8800", before]);
        await typeInto(run, code, "#0f0");
        await run.press(Key.Enter);
        expect([textOf(code), field.text]).toEqual(["#00ff00", "#00ff00"]);
        await typeInto(run, code, "green");
        await run.press(Key.Enter);
        expect([textOf(code), field.text]).toEqual(["#00ff00", "#00ff00"]);
        run.reading.press(Key.A, {ctrl: true});
        run.reading.press(Key.Backspace);
        expect([field.text, field.placeholder]).toEqual(["", "#ff8800"]);
        await run.press(Key.Enter);
        expect([textOf(code), field.text, tintsOf(run)]).toEqual(["#ff8800", "#ff8800", before]);
    }, RUN_TIMEOUT_MS);

    test("turns while it is dragged or stepped with the arrow keys, and outlives Reset", async () => {
        const run = await openShapes(TINTS_IN_SCENE, WIDE), [code] = run.keys("Sprite.tint");
        await run.see(code.face);
        await run.slide(code.face, 12);
        const turned = textOf(code);
        expect(turned).not.toBe("#ff8800");
        expect(run.reading.component(code.face, UiTextField).text).toBe(turned);
        await run.slide(code.face, -12);
        expect(textOf(code)).toBe("#ff8800");
        run.reading.click(code.face);
        await run.press(Key.Up);
        expect(textOf(code)).toBe("#ff9d00");
        await run.press(Key.Down);
        expect(textOf(code)).toBe("#ff8800");
        await run.press(Key.Up);
        const first = run.child(SHAPES);
        await run.pressButton(SHAPES, WorldAction.Reset);
        await run.seeWorld(SHAPES);
        expect(run.child(SHAPES)).not.toBe(first);
        expect([textOf(code), new Set(tintsOf(run))]).toEqual(["#ff9d00", new Set([Color.hex("#ff9d00")])]);
    }, RUN_TIMEOUT_MS);
});

describe("a colour on cells", () => {
    test("lies behind the text between the ends of the key, and fills the key while it is typed", async () => {
        const run = await openShapes(TINTS_IN_SCENE, WIDE, "cells"), [code] = run.keys("Sprite.tint"), {reading} = run;
        const {background} = reading.component(code.face, UiBox), own = TextColor.packedRgb(START_TINT);
        const [label] = childEntitiesOf(reading.world, code.face), [span] = reading.component(label, UiRichText).spans;
        expect([span.text, span.background, background === own]).toEqual(["#ff8800", own, false]);
        await run.see(code.face);
        run.reading.click(code.face);
        await run.run(1);
        expect(run.reading.component(code.face, UiBox).background).toBe(own);
    }, RUN_TIMEOUT_MS);
});

describe("the value of a prefab", () => {
    test("leaves copies alone that have their own, and reaches the other copies and later ones", async () => {
        const run = await openShapes(LAMPS, WIDE), [sentence, code] = run.keys("Sprite.tint"), [opacity] = run.keys("Sprite.opacity");
        expect([textOf(sentence), textOf(code), code.role]).toEqual(["#ff8800", "#ff8800", sentence.role]);
        await typeInto(run, sentence, "#112233");
        await run.press(Key.Enter);
        await typeInto(run, opacity, "0.25");
        await run.press(Key.Enter);
        run.child(SHAPES).entityManager.createEntity("later", [new LocalPosition(), new LocalToWorld(), Object.assign(new Sprite(), {tint: START_TINT})]);
        await run.run(2);
        expect(spritesByName(run)).toEqual({"own lamp": [OWN_TINT, 0.25], "own shade": [Color.hex("#112233"), OWN_OPACITY], lamp: [Color.hex("#112233"), 0.25], coin: [Color.hex("#112233"), 0.25], later: [Color.hex("#112233"), 0.25]});
    }, RUN_TIMEOUT_MS);
});

describe("a clip", () => {
    test("plays with the wanted timing and loop from where it was, also for later animators, and gets its own back", async () => {
        const run = await openShapes(CLIP, WIDE), [frameMs, sentence] = run.keys("SpriteAnimationClip.frameMs"), [loop] = run.keys("SpriteAnimationClip.loop");
        const animator = animatorOf(run), original = animator.animation!, clipOf = ({animation}: SpriteAnimator) => animation!.clipNamed("spin")!;
        expect([textOf(frameMs), textOf(sentence), textOf(loop)]).toEqual(["100", "100", "Once"]);
        await run.see(frameMs.face);
        await run.run(TICKS_TO_END);
        expect([animator.playing, animator.frame]).toEqual([false, FRAMES - 1]);
        await typeInto(run, frameMs, "400");
        await run.press(Key.Enter);
        expect([clipOf(animator).frameDurationsMs, textOf(sentence), animator.playing, animator.frame]).toEqual([[400, 400, 400, 400], "400", false, FRAMES - 1]);
        run.reading.click(loop.face);
        await run.run(2);
        expect([textOf(loop), clipOf(animator).loop, clipOf(animator).frameDurationsMs[0], animator.playing]).toEqual(["Loop", LoopMode.Loop, 400, true]);
        expect(animator.animation!.clipNamed("rest")).toBe(original.clipNamed("rest"));
        const {entityManager} = run.child(SHAPES), later = new SpriteAnimator(original, "spin");
        entityManager.createEntity("later", [new Sprite(), later]);
        await run.run(2);
        expect(run.view(SHAPES).entitiesWith("SpriteAnimator", ENABLED_ENTITIES).map(entity => entityManager.getComponent<SpriteAnimator>(entity, SpriteAnimator)!.animation)).toEqual([animator.animation, animator.animation]);
        for (const emptied of [frameMs, loop]) (emptied.role as Extract<LiveKey["role"], {kind: "value"}>).value.want(undefined);
        const {timeMs} = animator;
        await run.run(1);
        expect([animator.animation === original, clipOf(animator).frameDurationsMs[0], textOf(loop)]).toEqual([true, FRAME_MS, "Once"]);
        expect(animator.timeMs).toBeLessThan(timeMs);
    }, RUN_TIMEOUT_MS);

    test("keeps its changed timing after Reset", async () => {
        const run = await openShapes(CLIP, WIDE), [frameMs] = run.keys("SpriteAnimationClip.frameMs");
        await typeInto(run, frameMs, "-3");
        await run.press(Key.Enter);
        expect([textOf(frameMs), animatorOf(run).animation!.clipNamed("spin")!.durationMs]).toEqual(["1", FRAMES]);
        await run.pressButton(SHAPES, WorldAction.Reset);
        await run.seeWorld(SHAPES);
        expect([textOf(frameMs), animatorOf(run).animation!.clipNamed("spin")!.durationMs]).toEqual(["1", FRAMES]);
    }, RUN_TIMEOUT_MS);
});
