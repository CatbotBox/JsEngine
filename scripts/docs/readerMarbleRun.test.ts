import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import type {Component, ComponentCtor} from "../../src/engine/core";
import {LocalPosition, LocalRotation, LocalScale} from "../../src/engine/translation";
import {ENABLED_ENTITIES} from "../../docs/scripts/live/sceneView";
import {screenRectOf} from "../../docs/scripts/look/screenRect";
import {stopExampleWorlds} from "./exampleRun";
import {runReader} from "./testing/readerRun";
import type {ReaderRunOptions} from "./testing/readerRun";
import {WorldRun} from "./testing/worldRun";
import type {ScreenLength} from "./testing/worldRun";

afterEach(stopExampleWorlds);

const RUN_TIMEOUT_MS = 60_000;
const RUN = 0;
const HALF = 0.5;
const TOLERANCE_UNITS = 0.05;
const MARBLE_RADIUS = 0.3;
const TICKS_TO_REBUILD = 20;
const TICKS_WATCHED = 70;
const TICKS_TO_RETURN = 200;
const COLUMN_PX = 10;
const ROW_PX = 20;
const FRICTION = 0.25;
const TAKERS = "takesNumbers";
const FRICTION_HEADING = "friction";
const LIFT_HEADING = "give-an-entity-a-body";
const ORIGIN = {x: 0, y: 0};
const STRIP_SECTIONS = 1;

const WIDE: ReaderRunOptions = {columns: 192, rows: 54};
const NARROWER: ReaderRunOptions = {columns: 160, rows: 45};
const PHONE: ReaderRunOptions = {columns: 39, rows: 42};
const PHONE_ON_ITS_SIDE: ReaderRunOptions = {columns: 84, rows: 19};

const EXTREMES: readonly (readonly [name: string, values: readonly number[]])[] = [
    ["PhysicsBody.friction", [0, 1000]],
    ["PhysicsBody.restitution", [1000]],
    ["PhysicsBody.gravityFactor", [-5, 1000]],
    ["PhysicsSettings.gravityUnitsPerSecondSquared.1", [0, 9.81, -1000, 1e9, -9.81]],
];

interface Box {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
}

type Fields = Readonly<Record<string, unknown>>;

function lengthOf({columns, rows}: ReaderRunOptions): ScreenLength {
    return {width: columns * COLUMN_PX, height: rows! * ROW_PX};
}

async function openRun(options: ReaderRunOptions, more = ""): Promise<WorldRun> {
    const run = new WorldRun(await runReader("pixels", {...options, query: `page=guides/physics&examples=page${more}`}));
    await run.until("the run", () => run.world(RUN)?.run?.isLive === true && run.count(RUN, "RunPiece") > 0);
    await run.run(TICKS_TO_REBUILD);
    return run;
}

function partsOf(run: WorldRun, name: string): readonly {readonly fields: Fields, readonly box: Box}[] {
    const view = run.view(RUN), {entityManager} = view.child, type = view.registry!.byName(name)!.ctor as ComponentCtor<Component>;
    return view.entitiesWith(name, ENABLED_ENTITIES).map(entity => {
        const {x, y} = entityManager.getComponent<LocalPosition>(entity, LocalPosition) ?? ORIGIN, turn = entityManager.getComponent<LocalRotation>(entity, LocalRotation), size = entityManager.getComponent<LocalScale>(entity, LocalScale);
        const angle = turn === undefined ? 0 : Math.atan2(turn.z, turn.w) / HALF, width = size?.x ?? 0, height = size?.y ?? 0;
        const across = (Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * height) * HALF, down = (Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height) * HALF;
        return {fields: entityManager.getComponent(entity, type) as unknown as Fields, box: {left: x - across, right: x + across, top: y + down, bottom: y - down}};
    });
}

function marbleOf(run: WorldRun): Box {
    const [{box}] = partsOf(run, "Marble"), x = (box.left + box.right) * HALF, y = (box.top + box.bottom) * HALF;
    return {left: x - MARBLE_RADIUS, right: x + MARBLE_RADIUS, top: y + MARBLE_RADIUS, bottom: y - MARBLE_RADIUS};
}

function textsOf(run: WorldRun): readonly Box[] {
    const {world, shown: {article, built: {blocks}, layout: {page, text}}} = run.reading, [{fields}] = partsOf(run, "RunView"), unitRows = page.height / Number(fields.shownUnits), top = screenRectOf(world, article).y;
    return blocks.filter(({solid}) => solid.kind === "box" || solid.texts.length > 0).map(({entity, gapRows, solid}) => {
        const {y, height} = screenRectOf(world, entity), {left, columns} = solid.kind === "box" ? solid : text;
        return {left: left * HALF / unitRows, right: (left + columns) * HALF / unitRows, top: -(y - top + gapRows) / unitRows, bottom: -(y - top + height) / unitRows};
    });
}

function overlaps(one: Box, other: Box): boolean {
    return one.left < other.right - TOLERANCE_UNITS && one.right > other.left + TOLERANCE_UNITS && one.bottom < other.top - TOLERANCE_UNITS && one.top > other.bottom + TOLERANCE_UNITS;
}

function isInSight(run: WorldRun): boolean {
    const {left, right, top, bottom} = marbleOf(run), [{fields: {trackUnits, shownUnits}, box}] = partsOf(run, "RunView"), middle = (box.top + box.bottom) * HALF;
    return left > 0 && right < Number(trackUnits) && bottom < middle + Number(shownUnits) * HALF && top > middle - Number(shownUnits) * HALF;
}

function setNumber(run: WorldRun, name: string, value: number): void {
    const [{role}] = run.keys(name);
    if (role.kind === "value") role.value.change(value);
}

describe("the marble run beside the text", () => {
    test("keeps its boards off the text, also after the window has changed", async () => {
        const run = await openRun(WIDE, "&menu=hidden");
        for (const options of [WIDE, NARROWER]) {
            run.resize(lengthOf(options));
            await run.run(TICKS_TO_REBUILD);
            const texts = textsOf(run), pieces = partsOf(run, "RunPiece");
            expect(run.world(RUN).form).toBe("page");
            expect(pieces.length).toBeGreaterThan(texts.length / 2);
            expect(pieces.filter(({box}) => texts.some(text => overlaps(box, text)))).toEqual([]);
        }
    }, RUN_TIMEOUT_MS);

    test("gives every stage a section of the page", async () => {
        const run = await openRun(WIDE), headings = new Set(run.reading.shown.built.blocks.map(({headingId}) => headingId));
        expect(partsOf(run, "RunStage").filter(({fields}) => !headings.has(fields.heading as string))).toEqual([]);
        const sections = new Set(partsOf(run, "RunPiece").map(({fields}) => fields.section));
        expect(partsOf(run, "RunStage").every(({fields}) => sections.has(fields.heading))).toBe(true);
        expect(run.count(RUN, "MarbleLift")).toBe(1);
        expect(run.count(RUN, "LooseThing")).toBeGreaterThan(0);
    }, RUN_TIMEOUT_MS);

    test("takes the numbers of the section it stands in", async () => {
        const run = await openRun(WIDE, `&heading=${FRICTION_HEADING}`), {entityManager} = run.child(RUN), body = run.view(RUN).registry!.byName("PhysicsBody")!.ctor as ComponentCtor<Component>;
        setNumber(run, "PhysicsBody.friction", FRICTION);
        await run.run(TICKS_TO_REBUILD);
        const pieces = run.view(RUN).entitiesWith("RunPiece", ENABLED_ENTITIES), fields = partsOf(run, "RunPiece").map(part => part.fields);
        const frictions = pieces.map(entity => (entityManager.getComponent(entity, body) as unknown as {readonly friction: number}).friction);
        const changed = frictions.filter(friction => Math.abs(friction - FRICTION) < Number.EPSILON).length;
        expect(changed).toBeGreaterThan(0);
        expect(changed).toBe(fields.filter(({section, [TAKERS]: takes}) => takes === true && section === FRICTION_HEADING).length);
    }, RUN_TIMEOUT_MS);

    for (const [name, values] of EXTREMES) {
        test(`the marble keeps off the text and comes back with any ${name}`, async () => {
            const run = await openRun(WIDE, `&heading=${name.endsWith("friction") ? FRICTION_HEADING : "bounce"}`);
            for (const value of values) {
                setNumber(run, name, value);
                const texts = textsOf(run);
                for (let tick = 0; tick < TICKS_WATCHED; tick++) {
                    await run.run(1);
                    const moving = [marbleOf(run), ...partsOf(run, "LooseThing").map(({box}) => box)];
                    expect(moving.filter(box => texts.some(text => overlaps(box, text)))).toEqual([]);
                }
            }
            await run.until("the marble is back", () => isInSight(run));
            await run.run(TICKS_TO_RETURN);
            expect(isInSight(run)).toBe(true);
        }, RUN_TIMEOUT_MS);
    }
});

describe("the marble run where there is no room beside the text", () => {
    test("is a strip with the piece for the section that is read", async () => {
        const run = await openRun(PHONE, `&heading=${LIFT_HEADING}`);
        expect(run.world(RUN).form).toBe("strip");
        expect(partsOf(run, "RunSection").map(({fields}) => fields.heading)).toEqual([LIFT_HEADING]);
        expect(run.count(RUN, "MarbleLift")).toBe(1);
        run.reading.reader.open({address: "guides/physics", heading: FRICTION_HEADING});
        await run.run(TICKS_WATCHED);
        expect(run.count(RUN, "RunSection")).toBe(STRIP_SECTIONS);
        expect(partsOf(run, "RunSection")[0].fields.heading).toBe(FRICTION_HEADING);
        expect(run.count(RUN, "MarbleLift")).toBe(0);
        expect(isInSight(run) || marbleOf(run).left > 0).toBe(true);
    }, RUN_TIMEOUT_MS);

    test("is not there on a low screen, and the boxes work as before", async () => {
        const run = new WorldRun(await runReader("pixels", {...PHONE_ON_ITS_SIDE, query: "page=guides/physics&examples=page"}));
        await run.until("the page", () => run.live.worlds.length > 1);
        const index = run.live.worlds.findIndex(world => world.values.some(({name}) => name.path[0] === "friction"));
        await run.seeWorld(index);
        setNumber(run, "PhysicsBody.friction", FRICTION);
        await run.run(TICKS_TO_REBUILD);
        expect(run.world(RUN).place).toBe(undefined);
        expect(run.world(RUN).run).toBe(undefined);
        expect(new Set(run.valuesOf(index, "PhysicsBody", "friction")).size).toBe(1);
        expect(Math.abs(Number(run.valuesOf(index, "PhysicsBody", "friction")[0]) - FRICTION) < Number.EPSILON).toBe(true);
    }, RUN_TIMEOUT_MS);
});
