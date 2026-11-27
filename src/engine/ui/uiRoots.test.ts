import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import type {Component, Entity, EntityManager} from "../core";
import {Camera} from "../rendering/camera";
import {ScreenSize} from "../rendering/screenSize";
import {SceneRootOrder, setSceneRootOrder} from "../scene/sceneHierarchy";
import {Children} from "../translation/children";
import {Parent} from "../translation/parent";
import {UiBlocksGameInput} from "./uiBlocksGameInput";
import {UiDisplaySettings} from "./uiDisplaySettings";
import {UiLayout} from "./uiLayout";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiRect} from "./uiRect";
import {UiScale} from "./uiScale";
import {UiSortOrder} from "./uiSortOrder";
import {UiText} from "./uiText";
import {NOT_IN_TREE, UiTreeIndex} from "./uiTreeIndex";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const DOUBLE_SCALE = 2;
const TRIPLE_SCALE = 3;
const QUADRUPLE_SCALE = 4;
const FRONT = 5;
const BACK = -1;
const ENABLED = true;
const DISABLED = false;

interface RootSummary {
    readonly name: string | undefined;
    readonly scale: number;
    readonly blocksGameInput: boolean;
}

function text(value: string): UiText {
    const component = new UiText();
    component.text = value;
    return component;
}

function scaled(scale: number): UiScale {
    const component = new UiScale();
    component.scale = scale;
    return component;
}

function sortedAt(order: number): UiSortOrder {
    const component = new UiSortOrder();
    component.order = order;
    return component;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

describe("UI roots", () => {
    let world: World;
    let entityManager: EntityManager;

    function roots(): RootSummary[] {
        world.step();
        const index = world.resources.get(UiTreeIndex);
        return index.roots.map((node, slot) => ({
            name: entityManager.nameOf(index.entities[node]),
            scale: index.rootScales[slot],
            blocksGameInput: index.rootBlocksGameInput[slot],
        }));
    }

    function names(): (string | undefined)[] {
        return roots().map(root => root.name);
    }

    function widthOf(entity: Entity): number {
        return entityManager.getComponent<UiRect>(entity, UiRect)!.width;
    }

    function create(name: string, components: readonly Component[] = [], children: readonly Entity[] = []): Entity {
        const entity = entityManager.createEntity(name, components);
        if (children.length > 0) attach(entityManager, entity, children);
        return entity;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiLayoutSystem);
        entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("a UI node without a parent is a root that covers the screen", () => {
        const label = create("label", [text("score")]);
        expect(roots()).toEqual([{name: "label", scale: 1, blocksGameInput: false}]);
        expect(widthOf(label)).toBe(SCREEN_WIDTH);
    });

    test("a UI node under a parent without UiRect is a root, and its non-UI parent is not in the tree", () => {
        const label = create("label", [text("score")]);
        const group = create("group", [], [label]);
        expect(names()).toEqual(["label"]);
        expect(world.resources.get(UiTreeIndex).indexOf(group)).toBe(NOT_IN_TREE);
        expect(widthOf(label)).toBe(SCREEN_WIDTH);
    });

    test("UiScale, UiSortOrder and UiBlocksGameInput on the root itself apply to its tree", () => {
        create("plain", [text("plain")]);
        create("overlay", [text("overlay"), scaled(DOUBLE_SCALE), sortedAt(BACK), new UiBlocksGameInput()]);
        expect(roots()).toEqual([
            {name: "overlay", scale: DOUBLE_SCALE, blocksGameInput: true},
            {name: "plain", scale: 1, blocksGameInput: false},
        ]);
    });

    test("each setting comes from the nearest non-UI ancestor that has it", () => {
        const label = create("label", [text("score")]);
        const inner = create("inner", [scaled(DOUBLE_SCALE)], [label]);
        create("outer", [scaled(QUADRUPLE_SCALE), sortedAt(BACK), new UiBlocksGameInput()], [inner]);
        create("plain", [text("plain")]);
        expect(roots()).toEqual([
            {name: "label", scale: DOUBLE_SCALE, blocksGameInput: true},
            {name: "plain", scale: 1, blocksGameInput: false},
        ]);
        expect(widthOf(label)).toBe(SCREEN_WIDTH / DOUBLE_SCALE);
    });

    test("settings on a UI node that is not a root are ignored, and the search stops at a UI ancestor", () => {
        const nested = create("nested", [text("nested")]);
        const breaker = create("breaker", [], [nested]);
        const child = create("child", [text("child"), scaled(TRIPLE_SCALE), sortedAt(FRONT)]);
        create("top", [new UiLayout(), scaled(DOUBLE_SCALE), new UiBlocksGameInput()], [child, breaker]);
        expect(roots()).toEqual([
            {name: "top", scale: DOUBLE_SCALE, blocksGameInput: true},
            {name: "nested", scale: 1, blocksGameInput: false},
        ]);
    });

    test("UiDisplaySettings.scale is the scale of every root without its own UiScale", () => {
        create("display", [Object.assign(new UiDisplaySettings(), {scale: DOUBLE_SCALE})]);
        create("label", [text("label")]);
        create("own", [text("own"), scaled(TRIPLE_SCALE)]);
        expect(roots().map(root => root.scale)).toEqual([DOUBLE_SCALE, TRIPLE_SCALE]);
    });

    test("changing the display scale or a non-UI ancestor's settings lays the tree out again", () => {
        const display = create("display", [new UiDisplaySettings()]);
        const label = create("label", [text("score")]);
        const group = create("group", [], [label]);
        expect(roots().map(root => root.scale)).toEqual([1]);
        entityManager.getComponent<UiDisplaySettings>(display, UiDisplaySettings)!.scale = DOUBLE_SCALE;
        expect(roots().map(root => root.scale)).toEqual([DOUBLE_SCALE]);
        entityManager.addComponent(group, scaled(TRIPLE_SCALE));
        expect(roots().map(root => root.scale)).toEqual([TRIPLE_SCALE]);
        entityManager.getComponent<UiScale>(group, UiScale)!.scale = QUADRUPLE_SCALE;
        expect(roots().map(root => root.scale)).toEqual([QUADRUPLE_SCALE]);
        entityManager.removeComponent(group, UiScale);
        expect(roots().map(root => root.scale)).toEqual([DOUBLE_SCALE]);
        expect(widthOf(label)).toBe(SCREEN_WIDTH / DOUBLE_SCALE);
    });

    test("a sort order added to a non-UI ancestor reorders the roots", () => {
        const group = create("group");
        const front = create("front", [text("front")]);
        create("back", [text("back")]);
        attach(entityManager, group, [front]);
        expect(names()).toEqual(["front", "back"]);
        entityManager.addComponent(group, sortedAt(FRONT));
        expect(names()).toEqual(["back", "front"]);
    });

    test("disabling a non-UI ancestor hides the UI roots under it, and enabling it shows them again", () => {
        const score = create("score", [text("score")]);
        const lives = create("lives", [text("lives")]);
        const hud = create("hud", [], [score, lives]);
        create("outer", [], [hud]);
        create("plain", [text("plain")]);
        expect(names()).toEqual(["score", "lives", "plain"]);
        entityManager.setEnabledState(hud, DISABLED);
        expect(names()).toEqual(["plain"]);
        expect(world.resources.get(UiTreeIndex).indexOf(score)).toBe(NOT_IN_TREE);
        expect(widthOf(score)).toBe(0);
        entityManager.setEnabledState(hud, ENABLED);
        expect(names()).toEqual(["score", "lives", "plain"]);
        expect(widthOf(score)).toBe(SCREEN_WIDTH);
    });

    test("a disabled ancestor further up hides the roots below it too", () => {
        const label = create("label", [text("label")]);
        const group = create("group", [], [label]);
        const outer = create("outer", [], [group]);
        expect(names()).toEqual(["label"]);
        entityManager.setEnabledState(outer, DISABLED);
        expect(names()).toEqual([]);
        entityManager.setEnabledState(outer, ENABLED);
        expect(names()).toEqual(["label"]);
    });

    test("an edit to SceneRootOrder reorders the roots on the next frame, in place or by a new list", () => {
        const first = create("first", [text("first")]);
        const second = create("second", [text("second")]);
        const third = create("third", [text("third")]);
        expect(names()).toEqual(["first", "second", "third"]);
        setSceneRootOrder(world, [third, second, first]);
        expect(names()).toEqual(["third", "second", "first"]);
        const listed = world.resources.get(SceneRootOrder).roots;
        listed.splice(0, listed.length, second, first, third);
        expect(names()).toEqual(["second", "first", "third"]);
    });
});
