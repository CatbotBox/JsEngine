import {beforeEach, describe, expect, test} from "../../testing/harness";
import {attachChildren, componentOf, createUiTestWorld, labelled, scaled, sortedAt} from "../../testing/uiTestRig";
import type {Component, Entity, EntityManager, World} from "../../core";
import {SceneRootOrder, setSceneRootOrder} from "../../scene/sceneHierarchy";
import {UiBlocksGameInput} from "../input/uiBlocksGameInput";
import {UiDisplaySettings} from "./uiDisplaySettings";
import {UiLayout} from "./uiLayout";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiRect} from "./uiRect";
import {UiScale} from "./uiScale";
import {UiSortOrder} from "./uiSortOrder";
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
        return componentOf(entityManager, entity, UiRect).width;
    }

    function create(name: string, components: readonly Component[] = [], children: readonly Entity[] = []): Entity {
        const entity = entityManager.createEntity(name, components);
        if (children.length > 0) attachChildren(entityManager, entity, children);
        return entity;
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiLayoutSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    test("UiScale, UiSortOrder and UiBlocksGameInput on the root itself apply to its tree", () => {
        create("plain", [labelled("plain")]);
        create("overlay", [labelled("overlay"), scaled(DOUBLE_SCALE), sortedAt(BACK), new UiBlocksGameInput()]);
        expect(roots()).toEqual([
            {name: "overlay", scale: DOUBLE_SCALE, blocksGameInput: true},
            {name: "plain", scale: 1, blocksGameInput: false},
        ]);
    });

    test("each setting comes from the nearest non-UI ancestor that has it", () => {
        const label = create("label", [labelled("score")]);
        const inner = create("inner", [scaled(DOUBLE_SCALE)], [label]);
        create("outer", [scaled(QUADRUPLE_SCALE), sortedAt(BACK), new UiBlocksGameInput()], [inner]);
        create("plain", [labelled("plain")]);
        expect(roots()).toEqual([
            {name: "label", scale: DOUBLE_SCALE, blocksGameInput: true},
            {name: "plain", scale: 1, blocksGameInput: false},
        ]);
        expect(widthOf(label)).toBe(SCREEN_WIDTH / DOUBLE_SCALE);
    });

    test("settings on a UI node that is not a root are ignored, and the search stops at a UI ancestor", () => {
        const nested = create("nested", [labelled("nested")]);
        const breaker = create("breaker", [], [nested]);
        const child = create("child", [labelled("child"), scaled(TRIPLE_SCALE), sortedAt(FRONT)]);
        create("top", [new UiLayout(), scaled(DOUBLE_SCALE), new UiBlocksGameInput()], [child, breaker]);
        expect(roots()).toEqual([
            {name: "top", scale: DOUBLE_SCALE, blocksGameInput: true},
            {name: "nested", scale: 1, blocksGameInput: false},
        ]);
    });

    test("changing the display scale or a non-UI ancestor's settings lays the tree out again", () => {
        const display = world.resources.insert(new UiDisplaySettings());
        const label = create("label", [labelled("score")]);
        const group = create("group", [], [label]);
        const scale = () => roots()[0].scale;
        expect(scale()).toBe(1);
        display.scale = DOUBLE_SCALE;
        expect(scale()).toBe(DOUBLE_SCALE);
        entityManager.addComponent(group, scaled(TRIPLE_SCALE));
        expect(scale()).toBe(TRIPLE_SCALE);
        componentOf(entityManager, group, UiScale).scale = QUADRUPLE_SCALE;
        expect(scale()).toBe(QUADRUPLE_SCALE);
        entityManager.removeComponent(group, UiScale);
        expect(scale()).toBe(DOUBLE_SCALE);
        expect(widthOf(label)).toBe(SCREEN_WIDTH / DOUBLE_SCALE);
    });

    test("a sort order added to a non-UI ancestor reorders the roots", () => {
        const group = create("group");
        const front = create("front", [labelled("front")]);
        create("back", [labelled("back")]);
        attachChildren(entityManager, group, [front]);
        expect(names()).toEqual(["front", "back"]);
        entityManager.addComponent(group, sortedAt(FRONT));
        expect(names()).toEqual(["back", "front"]);
    });

    test("disabling a non-UI ancestor, near or further up, hides the UI roots under it, and enabling it shows them again", () => {
        const score = create("score", [labelled("score")]);
        const lives = create("lives", [labelled("lives")]);
        const hud = create("hud", [], [score, lives]);
        const outer = create("outer", [], [hud]);
        create("plain", [labelled("plain")]);
        expect(names()).toEqual(["score", "lives", "plain"]);
        entityManager.setEnabledState(hud, DISABLED);
        expect(names()).toEqual(["plain"]);
        expect(world.resources.get(UiTreeIndex).indexOf(score)).toBe(NOT_IN_TREE);
        expect(widthOf(score)).toBe(0);
        entityManager.setEnabledState(hud, ENABLED);
        expect(names()).toEqual(["score", "lives", "plain"]);
        expect(widthOf(score)).toBe(SCREEN_WIDTH);
        entityManager.setEnabledState(outer, DISABLED);
        expect(names()).toEqual(["plain"]);
    });

    test("an edit to SceneRootOrder reorders the roots on the next frame, in place or by a new list", () => {
        const first = create("first", [labelled("first")]);
        const second = create("second", [labelled("second")]);
        const third = create("third", [labelled("third")]);
        expect(names()).toEqual(["first", "second", "third"]);
        setSceneRootOrder(world, [third, second, first]);
        expect(names()).toEqual(["third", "second", "first"]);
        const listed = world.resources.get(SceneRootOrder).roots;
        listed.splice(0, listed.length, second, first, third);
        expect(names()).toEqual(["second", "first", "third"]);
    });
});
