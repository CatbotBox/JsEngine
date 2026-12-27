import {beforeEach, describe, expect, test} from "../../testing/harness";
import {attachChildren, clickAt, componentOf, createUiTestWorld, drawnCommandsOf, fixedSize, labelled, namedEvents, rectOf, scaled, stepWith} from "../../testing/uiTestRig";
import {System} from "../../core";
import type {Component, Entity, EntityManager, World} from "../../core";
import {NO_COVERED_SCREEN_EDGES} from "../../rendering/coveredScreenEdges";
import type {CoveredScreenEdges} from "../../rendering/coveredScreenEdges";
import {insertRenderBackendMarker} from "../../rendering/renderBackend";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {coverScreenEdges} from "../../rendering/screenSafeArea";
import {TextColor} from "../../rendering/textColor";
import {boxPaintOf} from "../boxPaint/uiBoxPaint";
import {UiBoxPaintSystem} from "../boxPaint/uiBoxPaintSystem";
import {UiHitTest} from "../input/uiHitTest";
import {UiInteractable} from "../input/uiInteractable";
import {UiPointerSystem} from "../input/uiPointerSystem";
import type {UiSizeMode} from "../layout/flexStyle";
import {UiBox} from "./uiBox";
import {UI_DRAW_BORDER, UI_DRAW_FILL, UI_DRAW_PAINTER, UiDrawList} from "./uiDrawList";
import {UiDrawListSystem} from "./uiDrawListSystem";
import {UiLayout} from "./uiLayout";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiOffset} from "./uiOffset";
import {UiRect} from "./uiRect";
import {UiScreenFit} from "./uiScreenFit";
import {UiScreenFitSystem} from "./uiScreenFitSystem";
import {UiScroll} from "./uiScroll";
import {UiSize} from "./uiSize";
import {UiTreeIndex} from "./uiTreeIndex";
import {UiWholeScreen} from "./uiWholeScreen";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 16;
const LEFT = 5;
const TOP = 2;
const RIGHT = 10;
const BOTTOM = 1;
const SAFE_WIDTH = SCREEN_WIDTH - LEFT - RIGHT;
const SAFE_HEIGHT = SCREEN_HEIGHT - TOP - BOTTOM;
const SAFE_END_X = SCREEN_WIDTH - RIGHT;
const SAFE_END_Y = SCREEN_HEIGHT - BOTTOM;
const ALL_SIDES: CoveredScreenEdges = {left: LEFT / SCREEN_WIDTH, top: TOP / SCREEN_HEIGHT, right: RIGHT / SCREEN_WIDTH, bottom: BOTTOM / SCREEN_HEIGHT};
const LEFT_SIDE: CoveredScreenEdges = {...NO_COVERED_SCREEN_EDGES, left: LEFT / SCREEN_WIDTH};
const RIGHT_SIDE: CoveredScreenEdges = {...NO_COVERED_SCREEN_EDGES, right: LEFT / SCREEN_WIDTH};
const DOUBLE_SCALE = 2;
const PANEL_WIDTH = 6;
const PANEL_HEIGHT = 4;
const BAR_HEIGHT = 2;
const WIDER_THAN_SAFE = SAFE_WIDTH + 1;
const TALLER_THAN_SAFE = SAFE_HEIGHT + 1;
const START = 0;
const CENTER = 0.5;
const NEAR_END = 0.75;
const END = 1;
const INWARD = 1;
const OUTWARD = -3;
const TAG_X = 1.25;
const TAG_Y = 0.5;
const HALF_OPACITY = 0.5;
const CORNER_RADIUS = 1;
const CLICKS: ReadonlySet<string> = new Set(["click"]);

type Quad = readonly [number, number, number, number];

function anchored(anchorX: number, anchorY: number, x = 0, y = 0): UiOffset {
    return Object.assign(new UiOffset(), {anchorX, anchorY, x, y});
}

function sized(widthMode: UiSizeMode, heightMode: UiSizeMode, limits: Partial<UiSize> = {}): UiSize {
    return Object.assign(new UiSize(), {widthMode, heightMode, width: PANEL_WIDTH, height: PANEL_HEIGHT}, limits);
}

function painted(box: Partial<UiBox> = {}): UiBox {
    return Object.assign(new UiBox(), {background: TextColor.BLUE}, box);
}

function clickable(): UiInteractable {
    return Object.assign(new UiInteractable(), {click: true});
}

class NameTagSystem extends System {
    private readonly _tags = this.createEntityQuery([UiOffset, UiWholeScreen]);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore() {
        return [UiLayoutSystem];
    }

    onUpdate() {
        this._tags.stream({write: {offset: UiOffset}}).consume(({offset}) => {
            offset.x = TAG_X;
            offset.y = TAG_Y;
            return undefined;
        });
    }
}

describe("UI roots on a screen with covered edges", () => {
    let world: World;
    let entityManager: EntityManager;

    function root(...components: readonly Component[]): Entity {
        return entityManager.createEntity("root", components);
    }

    function cover(edges: CoveredScreenEdges): void {
        coverScreenEdges(world, edges);
        world.step();
    }

    function rect(entity: Entity): Quad {
        return rectOf(entityManager, entity);
    }

    function clip(entity: Entity): Quad {
        const {clipLeft, clipTop, clipRight, clipBottom} = componentOf(entityManager, entity, UiRect);
        return [clipLeft, clipTop, clipRight, clipBottom];
    }

    function version(): number {
        return world.resources.get(UiTreeIndex).version;
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiLayoutSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    test("a root without a size or an offset fills the safe part, its children stay inside it and only the screen clips them", () => {
        const page = root(new UiLayout()), child = entityManager.createEntity("child", [labelled("child")]);
        attachChildren(entityManager, page, [child]);
        cover(ALL_SIDES);
        expect([rect(page), clip(page)]).toEqual([[LEFT, TOP, SAFE_WIDTH, SAFE_HEIGHT], [0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]]);
        expect([rect(child), clip(child)]).toEqual([[LEFT, TOP, SAFE_WIDTH, 1], [0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]]);
    });

    test("a root filling one axis takes the safe part of that axis and starts at the safe edge on the other", () => {
        const across = root(new UiLayout(), sized("fill", "fixed")), down = root(new UiLayout(), sized("fixed", "fill"), anchored(END, START));
        cover(ALL_SIDES);
        expect([rect(across), clip(across)]).toEqual([[LEFT, TOP, SAFE_WIDTH, PANEL_HEIGHT], [0, TOP, SCREEN_WIDTH, TOP + PANEL_HEIGHT]]);
        expect([rect(down), clip(down)]).toEqual([[SAFE_END_X - PANEL_WIDTH, TOP, PANEL_WIDTH, SAFE_HEIGHT], [SAFE_END_X - PANEL_WIDTH, 0, SAFE_END_X, SCREEN_HEIGHT]]);
    });

    test("a root that fills an axis up to its own maximum is placed like any other sized root", () => {
        const limits = {maxWidth: PANEL_WIDTH, maxHeight: PANEL_HEIGHT};
        const inFlow = root(new UiLayout(), sized("fill", "fill", limits)), atEnd = root(new UiLayout(), sized("fill", "fill", limits), anchored(END, END));
        cover(ALL_SIDES);
        expect([rect(inFlow), clip(inFlow)]).toEqual([[LEFT, TOP, PANEL_WIDTH, PANEL_HEIGHT], [LEFT, TOP, LEFT + PANEL_WIDTH, TOP + PANEL_HEIGHT]]);
        expect(rect(atEnd)).toEqual([SAFE_END_X - PANEL_WIDTH, SAFE_END_Y - PANEL_HEIGHT, PANEL_WIDTH, PANEL_HEIGHT]);
    });

    test("a root that fills the screen and is moved keeps its displacement from the safe edge", () => {
        const moved = root(new UiLayout(), sized("fill", "fill"), anchored(START, START, INWARD, INWARD));
        cover(ALL_SIDES);
        expect([rect(moved), clip(moved)]).toEqual([[LEFT + INWARD, TOP + INWARD, SAFE_WIDTH, SAFE_HEIGHT], [INWARD, INWARD, SCREEN_WIDTH, SCREEN_HEIGHT]]);
    });

    test("a sized root without an offset starts at the safe corner", () => {
        const panel = root(new UiLayout(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT));
        cover(ALL_SIDES);
        expect([rect(panel), clip(panel)]).toEqual([[LEFT, TOP, PANEL_WIDTH, PANEL_HEIGHT], [LEFT, TOP, LEFT + PANEL_WIDTH, TOP + PANEL_HEIGHT]]);
    });

    test("a root anchored to an edge moves in by what covers that edge, also when it reaches out over it", () => {
        const placements: readonly (readonly [UiOffset, readonly [number, number]])[] = [
            [anchored(START, START), [LEFT, TOP]],
            [anchored(START, START, INWARD, INWARD), [LEFT + INWARD, TOP + INWARD]],
            [anchored(START, START, OUTWARD, OUTWARD), [LEFT + OUTWARD, TOP + OUTWARD]],
            [anchored(END, END), [SAFE_END_X - PANEL_WIDTH, SAFE_END_Y - PANEL_HEIGHT]],
            [anchored(END, END, -OUTWARD, -OUTWARD), [SAFE_END_X - PANEL_WIDTH - OUTWARD, SAFE_END_Y - PANEL_HEIGHT - OUTWARD]],
            [anchored(START, END), [LEFT, SAFE_END_Y - PANEL_HEIGHT]],
        ];
        const roots = placements.map(([offset]) => root(new UiLayout(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT), offset));
        cover(ALL_SIDES);
        expect(roots.map(entity => rect(entity).slice(0, 2))).toEqual(placements.map(([, corner]) => [...corner]));
    });

    test("a centred root stays in the middle of the screen until it would touch a covered edge", () => {
        const free = root(new UiLayout(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT), anchored(CENTER, CENTER));
        const touchingEnd = root(new UiLayout(), fixedSize(SAFE_WIDTH - 1, PANEL_HEIGHT), anchored(CENTER, CENTER));
        const touchingStart = root(new UiLayout(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT), anchored(CENTER, CENTER, 1 - SCREEN_WIDTH * CENTER, 0));
        const tooLarge = root(new UiLayout(), fixedSize(WIDER_THAN_SAFE, TALLER_THAN_SAFE), anchored(CENTER, CENTER));
        cover(ALL_SIDES);
        expect(rect(free)).toEqual([(SCREEN_WIDTH - PANEL_WIDTH) * CENTER, (SCREEN_HEIGHT - PANEL_HEIGHT) * CENTER, PANEL_WIDTH, PANEL_HEIGHT]);
        expect(rect(touchingEnd)[0]).toBe(LEFT + 1);
        expect(rect(touchingStart)[0]).toBe(LEFT);
        expect(rect(tooLarge)).toEqual([LEFT, TOP, WIDER_THAN_SAFE, TALLER_THAN_SAFE]);
    });

    test("an anchor between the middle and an edge moves in by its share of what covers that edge", () => {
        const panel = root(new UiLayout(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT), anchored(NEAR_END, START));
        cover(ALL_SIDES);
        expect(rect(panel)[0]).toBe(NEAR_END * (SCREEN_WIDTH - PANEL_WIDTH) - RIGHT * CENTER);
    });

    test("a centred root wholly outside the screen is not pulled in", () => {
        const outside = root(new UiLayout(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT), anchored(CENTER, CENTER, SCREEN_WIDTH, -SCREEN_HEIGHT));
        world.step();
        const before = rect(outside);
        cover(ALL_SIDES);
        expect(rect(outside)).toEqual(before);
    });

    test("one covered side leaves the other sides and the other axis alone", () => {
        const page = root(new UiLayout()), atEnd = root(new UiLayout(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT), anchored(END, END));
        const overUncovered = root(new UiLayout(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT), anchored(CENTER, CENTER, SCREEN_WIDTH * CENTER, 0));
        cover(LEFT_SIDE);
        const freeX = SCREEN_WIDTH - PANEL_WIDTH, freeY = SCREEN_HEIGHT - PANEL_HEIGHT;
        expect(rect(page)).toEqual([LEFT, 0, SCREEN_WIDTH - LEFT, SCREEN_HEIGHT]);
        expect(rect(atEnd)).toEqual([freeX, freeY, PANEL_WIDTH, PANEL_HEIGHT]);
        expect(rect(overUncovered)[0]).toBe(freeX * CENTER + SCREEN_WIDTH * CENTER);
        cover(RIGHT_SIDE);
        expect(rect(page)).toEqual([0, 0, SCREEN_WIDTH - LEFT, SCREEN_HEIGHT]);
        expect(rect(atEnd)).toEqual([freeX - LEFT, freeY, PANEL_WIDTH, PANEL_HEIGHT]);
    });

    test("covered edges are measured in units of a root's own scale", () => {
        const page = root(new UiLayout(), scaled(DOUBLE_SCALE)), atEnd = root(new UiLayout(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT), anchored(END, END), scaled(DOUBLE_SCALE));
        cover(ALL_SIDES);
        expect(rect(page)).toEqual([LEFT / DOUBLE_SCALE, TOP / DOUBLE_SCALE, SAFE_WIDTH / DOUBLE_SCALE, SAFE_HEIGHT / DOUBLE_SCALE]);
        expect(rect(atEnd)).toEqual([SAFE_END_X / DOUBLE_SCALE - PANEL_WIDTH, SAFE_END_Y / DOUBLE_SCALE - PANEL_HEIGHT, PANEL_WIDTH, PANEL_HEIGHT]);
    });

    test("changing the covered edges lays the roots out again, clearing them leaves nothing behind, and unchanged ones lay out nothing", () => {
        const roots = [
            root(new UiLayout()), root(new UiLayout(), sized("fill", "fit"), anchored(CENTER, END)), root(new UiLayout(), sized("fit", "fill")),
            root(labelled("text")), root(labelled("text"), anchored(START, END, INWARD, INWARD)), root(labelled("text"), anchored(CENTER, CENTER)),
        ];
        world.step();
        const shown = () => roots.map(entity => [rect(entity), clip(entity)]);
        const uncovered = shown();
        cover(ALL_SIDES);
        const covered = shown(), coveredVersion = version();
        expect(covered).not.toEqual(uncovered);
        cover({...ALL_SIDES});
        world.step();
        expect([shown(), version()]).toEqual([covered, coveredVersion]);
        cover(LEFT_SIDE);
        expect(rect(roots[0])).toEqual([LEFT, 0, SCREEN_WIDTH - LEFT, SCREEN_HEIGHT]);
        cover(NO_COVERED_SCREEN_EDGES);
        expect(shown()).toEqual(uncovered);
        const settledVersion = version();
        world.step();
        expect(version()).toBe(settledVersion);
    });

    test("a root with UiWholeScreen lies where it lies on an uncovered screen, and taking the component off moves it into the safe part", () => {
        const page = root(new UiLayout(), new UiWholeScreen()), corner = root(labelled("text"), anchored(END, END), new UiWholeScreen());
        world.step();
        const uncovered = [page, corner].map(entity => [rect(entity), clip(entity)]);
        cover(ALL_SIDES);
        expect([page, corner].map(entity => [rect(entity), clip(entity)])).toEqual(uncovered);
        entityManager.removeComponent(page, UiWholeScreen);
        world.step();
        expect(rect(page)).toEqual([LEFT, TOP, SAFE_WIDTH, SAFE_HEIGHT]);
        entityManager.addComponent(page, new UiWholeScreen());
        world.step();
        expect(rect(page)).toEqual([0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]);
    });

    test("UiWholeScreen on an entity outside the UI holds for the roots below it", () => {
        const group = entityManager.createEntity("group", []), page = root(new UiLayout());
        attachChildren(entityManager, group, [page]);
        cover(ALL_SIDES);
        expect(rect(page)).toEqual([LEFT, TOP, SAFE_WIDTH, SAFE_HEIGHT]);
        entityManager.addComponent(group, new UiWholeScreen());
        world.step();
        expect(rect(page)).toEqual([0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]);
    });

    test("a name tag that a system places in screen coordinates stays exactly there", () => {
        world.getOrCreateSystem(NameTagSystem);
        const tag = root(labelled("tag"), new UiOffset(), new UiWholeScreen());
        cover(ALL_SIDES);
        expect(rect(tag).slice(0, 2)).toEqual([TAG_X, TAG_Y]);
    });
});

describe("the UI display scale on a screen with covered edges", () => {
    test("UiScreenFit fits the scale to the safe part", () => {
        const {world, entityManager} = createUiTestWorld([UiLayoutSystem, UiScreenFitSystem], SCREEN_WIDTH, SCREEN_HEIGHT);
        insertRenderBackendMarker(world, "gpu");
        world.resources.insert(Object.assign(new UiScreenFit(), {referenceColumns: SAFE_WIDTH, referenceRows: 1, minLayoutColumns: SAFE_WIDTH, minLayoutRows: 1, scaleStep: CENTER}));
        entityManager.createEntity("root", [new UiLayout()]);
        world.step();
        const uncovered = world.resources.get(UiScreenFit).fittedScale;
        coverScreenEdges(world, ALL_SIDES);
        world.step();
        expect([uncovered, world.resources.get(UiScreenFit).fittedScale, world.resources.get(UiTreeIndex).rootScales]).toEqual([1.5, 1, [1]]);
    });
});

describe("drawing roots on a screen with covered edges", () => {
    let world: World;
    let entityManager: EntityManager;

    function drawn(kind: number): Quad[] {
        world.step();
        return drawnCommandsOf(world.resources.get(UiDrawList)).filter(command => command.kind === kind).map(({x, y, width, height}): Quad => [x, y, width, height]);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem, UiBoxPaintSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
        insertRenderBackendMarker(world, "gpu");
        coverScreenEdges(world, ALL_SIDES);
    });

    test("the background of a root that fills the screen is one fill reaching the screen's edges", () => {
        entityManager.createEntity("page", [new UiLayout(), painted()]);
        expect(drawn(UI_DRAW_FILL)).toEqual([[0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]]);
        coverScreenEdges(world, NO_COVERED_SCREEN_EDGES);
        expect(drawn(UI_DRAW_FILL)).toEqual([[0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]]);
    });

    test("a background reaches the screen's edges only on the axis its root fills", () => {
        entityManager.createEntity("bar", [new UiLayout(), painted(), sized("fill", "fixed")]);
        expect(drawn(UI_DRAW_FILL)).toEqual([[0, TOP, SCREEN_WIDTH, PANEL_HEIGHT]]);
    });

    test("a background inside a border or with rounded corners stays inside the safe part", () => {
        const safe: Quad = [LEFT, TOP, SAFE_WIDTH, SAFE_HEIGHT];
        entityManager.createEntity("bordered", [new UiLayout(), painted({border: "single"})]);
        entityManager.createEntity("rounded", [new UiLayout(), painted({cornerRadius: CORNER_RADIUS})]);
        expect([drawn(UI_DRAW_FILL), drawn(UI_DRAW_BORDER)]).toEqual([[safe, safe], [safe]]);
    });

    test("a see-through fill of a root that fills the screen reaches the edges in one piece, one with a hairline stays inside", () => {
        const fill = {fillColor: TextColor.BLUE, fillOpacity: HALF_OPACITY};
        entityManager.createEntity("backdrop", [new UiLayout(), new UiBox(), boxPaintOf(fill)]);
        entityManager.createEntity("framed", [new UiLayout(), new UiBox(), boxPaintOf({...fill, hairlineEdges: "all", hairlineColor: TextColor.WHITE})]);
        expect(drawn(UI_DRAW_PAINTER)).toEqual([[0, 0, SCREEN_WIDTH, SCREEN_HEIGHT], [LEFT, TOP, SAFE_WIDTH, SAFE_HEIGHT]]);
    });

    test("a root with UiWholeScreen draws over the whole screen, border included", () => {
        entityManager.createEntity("frame", [new UiLayout(), painted({border: "single"}), new UiWholeScreen()]);
        expect([drawn(UI_DRAW_FILL), drawn(UI_DRAW_BORDER)]).toEqual([[[0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]], [[0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]]]);
    });
});

describe("drawing nodes inside a root on a screen with covered edges", () => {
    let world: World;
    let entityManager: EntityManager;

    function drawn(kind: number = UI_DRAW_FILL): Quad[] {
        world.step();
        return drawnCommandsOf(world.resources.get(UiDrawList)).filter(command => command.kind === kind).map(({x, y, width, height}): Quad => [x, y, width, height]);
    }

    function node(...components: readonly Component[]): Entity {
        return entityManager.createEntity("node", components);
    }

    function rootOf(children: readonly Entity[], ...components: readonly Component[]): void {
        attachChildren(entityManager, node(Object.assign(new UiLayout(), {align: "stretch"}), ...components), children);
    }

    function bar(...components: readonly Component[]): Entity {
        return node(painted(), sized("fit", "fixed", {height: BAR_HEIGHT}), ...components);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiPointerSystem, UiDrawListSystem, UiBoxPaintSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
        insertRenderBackendMarker(world, "gpu");
        coverScreenEdges(world, ALL_SIDES);
    });

    test("bars across a header reach the screen's sides, and only their backgrounds do", () => {
        const texts = [node(labelled("text")), node(labelled("text"))], bars = [bar(clickable(), new UiLayout()), bar(clickable(), new UiLayout())];
        bars.forEach((each, index) => attachChildren(entityManager, each, [texts[index]]));
        rootOf(bars, sized("fill", "fit"), anchored(START, START));
        expect(drawn()).toEqual([[0, TOP, SCREEN_WIDTH, BAR_HEIGHT], [0, TOP + BAR_HEIGHT, SCREEN_WIDTH, BAR_HEIGHT]]);
        expect(bars.map(each => rectOf(entityManager, each))).toEqual([[LEFT, TOP, SAFE_WIDTH, BAR_HEIGHT], [LEFT, TOP + BAR_HEIGHT, SAFE_WIDTH, BAR_HEIGHT]]);
        expect(texts.map(each => rectOf(entityManager, each)[0])).toEqual([LEFT, LEFT]);
        const clicks = [LEFT - 1, LEFT].map(x => {
            stepWith(world, clickAt(x, TOP));
            return namedEvents(world, CLICKS).length;
        });
        expect(clicks).toEqual([0, 1]);
    });

    test("a background continues past the edges its node touches and past no other", () => {
        const corners: readonly (readonly [UiOffset, Quad])[] = [
            [anchored(START, CENTER), [0, TOP + (SAFE_HEIGHT - PANEL_HEIGHT) * CENTER, LEFT + PANEL_WIDTH, PANEL_HEIGHT]],
            [anchored(CENTER, START), [LEFT + (SAFE_WIDTH - PANEL_WIDTH) * CENTER, 0, PANEL_WIDTH, TOP + PANEL_HEIGHT]],
            [anchored(END, END), [SAFE_END_X - PANEL_WIDTH, SAFE_END_Y - PANEL_HEIGHT, PANEL_WIDTH + RIGHT, PANEL_HEIGHT + BOTTOM]],
            [anchored(CENTER, CENTER), [LEFT + (SAFE_WIDTH - PANEL_WIDTH) * CENTER, TOP + (SAFE_HEIGHT - PANEL_HEIGHT) * CENTER, PANEL_WIDTH, PANEL_HEIGHT]],
            [anchored(START, START, INWARD, INWARD), [LEFT + INWARD, TOP + INWARD, PANEL_WIDTH, PANEL_HEIGHT]],
        ];
        rootOf(corners.map(([offset]) => node(painted(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT), offset)));
        expect(drawn()).toEqual(corners.map(([, quad]) => quad));
    });

    test("a node of its own scale continues past the edge in its own units", () => {
        rootOf([bar(scaled(DOUBLE_SCALE))]);
        expect(drawn()).toEqual([[0, 0, SCREEN_WIDTH / DOUBLE_SCALE, (TOP + BAR_HEIGHT) / DOUBLE_SCALE]]);
    });

    for (const [name, clipping] of [["a scroll area", new UiScroll()], ["a node that clips", Object.assign(new UiLayout(), {clip: true})]] as const) {
        test(`nothing inside ${name} continues past the edge`, () => {
            const area = node(clipping, sized("fill", "fill"));
            attachChildren(entityManager, area, [bar()]);
            rootOf([area]);
            expect(drawn()).toEqual([[LEFT, TOP, SAFE_WIDTH, BAR_HEIGHT]]);
        });
    }

    test("a bordered or rounded node stays inside the safe part, and so does a see-through fill with a hairline", () => {
        const fill = {fillColor: TextColor.BLUE, fillOpacity: HALF_OPACITY};
        rootOf([
            node(painted({border: "single"}), sized("fit", "fixed", {height: BAR_HEIGHT})), node(painted({cornerRadius: CORNER_RADIUS}), sized("fit", "fixed", {height: BAR_HEIGHT})),
            node(new UiBox(), boxPaintOf(fill), sized("fit", "fixed", {height: BAR_HEIGHT})),
            node(new UiBox(), boxPaintOf({...fill, hairlineEdges: "all", hairlineColor: TextColor.WHITE}), sized("fit", "fixed", {height: BAR_HEIGHT})),
        ], sized("fill", "fit"));
        const row = (index: number): Quad => [LEFT, TOP + index * BAR_HEIGHT, SAFE_WIDTH, BAR_HEIGHT];
        expect([drawn(UI_DRAW_FILL), drawn(UI_DRAW_PAINTER)]).toEqual([[row(0), row(1)], [[0, TOP + 2 * BAR_HEIGHT, SCREEN_WIDTH, BAR_HEIGHT], row(3)]]);
    });

    test("a root that is smaller than the screen or covers all of it changes nothing for the nodes inside it", () => {
        rootOf([bar()], fixedSize(SAFE_WIDTH, PANEL_HEIGHT), anchored(START, START));
        rootOf([bar()], new UiWholeScreen());
        expect(drawn()).toEqual([[LEFT, TOP, SAFE_WIDTH, BAR_HEIGHT], [0, 0, SCREEN_WIDTH, BAR_HEIGHT]]);
    });

    test("an empty node at the edge draws nothing over it", () => {
        rootOf([node(painted(), fixedSize(0, PANEL_HEIGHT), anchored(START, START))]);
        expect(drawn().filter(([, , width]) => width > 0)).toEqual([]);
    });

    test("uncovering the edges leaves nothing behind", () => {
        rootOf([bar(), bar()]);
        const covered = drawn(), index = world.resources.get(UiTreeIndex);
        const reached = [...index.reachedScreenEdges.subarray(0, index.count)];
        coverScreenEdges(world, NO_COVERED_SCREEN_EDGES);
        expect(drawn()).toEqual([[0, 0, SCREEN_WIDTH, BAR_HEIGHT], [0, BAR_HEIGHT, SCREEN_WIDTH, BAR_HEIGHT]]);
        expect([...index.reachedScreenEdges.subarray(0, index.count)]).toEqual([0, 0, 0]);
        coverScreenEdges(world, ALL_SIDES);
        expect(drawn()).toEqual(covered);
        expect([...index.reachedScreenEdges.subarray(0, index.count)]).toEqual(reached);
        expect(covered).toEqual([[0, 0, SCREEN_WIDTH, TOP + BAR_HEIGHT], [0, TOP + BAR_HEIGHT, SCREEN_WIDTH, BAR_HEIGHT]]);
    });
});

describe("pressing roots on a screen with covered edges", () => {
    let world: World;
    let entityManager: EntityManager;

    function clicksAt(x: number, y: number): string[] {
        stepWith(world, clickAt(x, y));
        return namedEvents(world, CLICKS);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiPointerSystem, UiDrawListSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    test("a button is pressed where it is drawn and not where it was before the edges were covered", () => {
        const button = entityManager.createEntity("button", [painted(), clickable(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT), anchored(END, END)]);
        world.step();
        const oldX = SCREEN_WIDTH - 1, oldY = SCREEN_HEIGHT - 1;
        expect(clicksAt(oldX, oldY)).toEqual(["click button"]);
        coverScreenEdges(world, ALL_SIDES);
        world.step();
        const [x, y] = rectOf(entityManager, button);
        const fills = drawnCommandsOf(world.resources.get(UiDrawList)).filter(command => command.kind === UI_DRAW_FILL);
        expect(fills.map(fill => [fill.x, fill.y])).toEqual([[x, y]]);
        expect([clicksAt(oldX, oldY), clicksAt(x, y)]).toEqual([[], ["click button"]]);
    });

    test("a painted root that fills the screen is pressed over a covered edge too, a bordered one only inside its border", () => {
        const page = entityManager.createEntity("page", [new UiLayout(), painted(), clickable()]);
        coverScreenEdges(world, ALL_SIDES);
        world.step();
        expect([clicksAt(0, 0), clicksAt(SCREEN_WIDTH - 1, SCREEN_HEIGHT - 1), clicksAt(LEFT, TOP)]).toEqual([["click page"], ["click page"], ["click page"]]);
        componentOf(entityManager, page, UiBox).border = "single";
        world.step();
        expect([clicksAt(0, 0), clicksAt(LEFT, TOP)]).toEqual([[], ["click page"]]);
    });

    test("a root that takes every press takes those over a covered edge", () => {
        entityManager.createEntity("shield", [new UiLayout(), clickable(), Object.assign(new UiHitTest(), {mode: "always"})]);
        coverScreenEdges(world, ALL_SIDES);
        world.step();
        expect(clicksAt(0, SCREEN_HEIGHT - 1)).toEqual(["click shield"]);
    });
});
