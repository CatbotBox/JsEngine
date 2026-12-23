import {beforeEach, describe, expect, test} from "../../testing/harness";
import {attachChildren, componentOf, createUiTestWorld, labelled, rectOf, scaled} from "../../testing/uiTestRig";
import {World} from "../../core";
import type {Entity, EntityManager} from "../../core";
import {Camera} from "../../rendering/camera";
import {ComponentType} from "../../core/componentType";
import {ScreenSize} from "../../rendering/screenSize";
import {untrackedComponentOf} from "../../scene/sceneHierarchy";
import {UiLayout} from "./uiLayout";
import {UiLayoutHooks} from "./uiLayoutHooks";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiRect} from "./uiRect";
import {UiScroll} from "./uiScroll";
import {UiScrollLayoutSystem} from "./uiScrollLayoutSystem";
import {UiSize} from "./uiSize";
import {UiText} from "./uiText";
import {UiTreeIndex} from "./uiTreeIndex";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const TAMPERED_X = 999;
const ENABLED = true;
const DISABLED = false;

describe("UiLayoutSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let camera: Entity;
    let root: Entity;
    let title: Entity;
    let group: Entity;
    let left: Entity;
    let right: Entity;
    let footer: Entity;

    function itemsOf(count: number): Entity[] {
        return Array.from({length: count}, (_, index) => entityManager.createEntity("item", [labelled(`item ${index}`)]));
    }

    beforeEach(() => {
        ({world, entityManager, camera} = createUiTestWorld([UiLayoutSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
        root = entityManager.createEntity("root", [new UiLayout()]);
        title = entityManager.createEntity("title", [labelled("Settings")]);
        group = entityManager.createEntity("group", [Object.assign(new UiLayout(), {direction: "row", gap: 1, align: "start"})]);
        left = entityManager.createEntity("left", [labelled("abc")]);
        right = entityManager.createEntity("right", [labelled("de\nfg")]);
        footer = entityManager.createEntity("footer", [labelled("ok")]);
        attachChildren(entityManager, root, [title, group, footer]);
        attachChildren(entityManager, group, [left, right]);
    });

    test("a root covers the camera's screen and lays out its column, nested rows included", () => {
        world.step();
        expect([root, title, group, left, right, footer].map(entity => rectOf(entityManager, entity)))
            .toEqual([[0, 0, SCREEN_WIDTH, SCREEN_HEIGHT], [0, 0, SCREEN_WIDTH, 1], [0, 1, SCREEN_WIDTH, 2], [0, 1, 3, 1], [4, 1, 2, 2], [0, 3, SCREEN_WIDTH, 1]]);
        const clip = componentOf(entityManager, right, UiRect);
        expect([clip.clipLeft, clip.clipTop, clip.clipRight, clip.clipBottom]).toEqual([0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]);
    });

    test("installed text metrics lay text out by their advances, again when their version changes, and columns return without them", () => {
        const firstAdvance = 0.5, secondAdvance = 2;
        let advance = firstAdvance;
        const metrics = {advanceOf: () => advance, caretUnits: firstAdvance, version: 1};
        const leftWidth = () => rectOf(entityManager, left)[2];
        world.step();
        expect(leftWidth()).toBe("abc".length);
        world.resources.getOrCreate(UiLayoutHooks).text = metrics;
        world.step();
        expect(leftWidth()).toBe("abc".length * firstAdvance);
        advance = secondAdvance;
        world.step();
        expect(leftWidth()).toBe("abc".length * firstAdvance);
        metrics.version++;
        world.step();
        expect(leftWidth()).toBe("abc".length * secondAdvance);
        world.resources.get(UiLayoutHooks).text = undefined;
        world.step();
        expect(leftWidth()).toBe("abc".length);
    });

    test("the tree index lists each root's nodes in pre-order with parents, depths and subtree ends", () => {
        world.step();
        const index = world.resources.get(UiTreeIndex);
        expect(index.roots).toEqual([0]);
        expect(index.entities).toEqual([root, title, group, left, right, footer]);
        expect(Array.from(index.parentIndex.subarray(0, index.count))).toEqual([-1, 0, 0, 2, 2, 0]);
        expect(Array.from(index.depth.subarray(0, index.count))).toEqual([0, 1, 1, 2, 2, 1]);
        expect(Array.from(index.subtreeEnd.subarray(0, index.count))).toEqual([6, 2, 5, 4, 5, 6]);
    });

    test("nothing is laid out again while nothing it reads changes, its own writes included", () => {
        const list = entityManager.createEntity("list", [new UiScroll()]);
        attachChildren(entityManager, root, [title, group, footer, list]);
        componentOf(entityManager, list, UiScroll).scrollY = 10;
        world.step();
        expect(componentOf(entityManager, list, UiScroll).scrollY).toBe(0);
        world.step();
        componentOf(entityManager, footer, UiRect).x = TAMPERED_X;
        world.step();
        world.step();
        expect(rectOf(entityManager, footer)[0]).toBe(TAMPERED_X);
    });

    test("changing a text lays the tree out again", () => {
        world.step();
        componentOf(entityManager, footer, UiRect).x = TAMPERED_X;
        componentOf(entityManager, right, UiText).text = "de\nfg\nhi";
        world.step();
        expect(rectOf(entityManager, footer)).toEqual([0, 4, SCREEN_WIDTH, 1]);
    });

    test("a screen size written without change tracking, as the backends' camera sizing does, lays the tree out again", () => {
        world.step();
        untrackedComponentOf<ScreenSize>(world, camera, ComponentType.of(ScreenSize))!.y = SCREEN_HEIGHT * 2;
        world.step();
        expect(rectOf(entityManager, root)[3]).toBe(SCREEN_HEIGHT * 2);
    });

    test("a disabled child is skipped with its subtree, enabling it brings it back, and a destroyed one is gone", () => {
        world.step();
        entityManager.setEnabledState(group, DISABLED);
        world.step();
        expect(rectOf(entityManager, footer)[1]).toBe(1);
        expect(world.resources.get(UiTreeIndex).entities).toEqual([root, title, footer]);
        entityManager.setEnabledState(group, ENABLED);
        world.step();
        expect(rectOf(entityManager, footer)[1]).toBe(3);
        entityManager.destroyEntity(title);
        world.step();
        expect(rectOf(entityManager, footer)[1]).toBe(2);
    });

    test("a child without UiRect takes no space and a UI node under it starts a root of its own", () => {
        const plain = entityManager.createEntity("plain");
        const detached = entityManager.createEntity("detached", [labelled("detached")]);
        attachChildren(entityManager, root, [title, plain, group, footer]);
        attachChildren(entityManager, plain, [detached]);
        world.step();
        const index = world.resources.get(UiTreeIndex);
        expect(index.roots.map(rootIndex => index.entities[rootIndex])).toEqual([root, detached]);
        expect(rectOf(entityManager, detached)).toEqual([0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]);
        expect(rectOf(entityManager, footer)[1]).toBe(3);
    });

    test("without exactly one enabled camera the layout waits and runs once there is one", () => {
        entityManager.setEnabledState(camera, DISABLED);
        world.step();
        expect(rectOf(entityManager, root)[2]).toBe(0);
        entityManager.setEnabledState(camera, ENABLED);
        world.step();
        expect(rectOf(entityManager, root)[2]).toBe(SCREEN_WIDTH);
        const second = entityManager.createEntity("second camera", [new Camera()]);
        entityManager.addComponent(root, scaled(2));
        world.step();
        expect(rectOf(entityManager, root)[2]).toBe(SCREEN_WIDTH);
        entityManager.destroyEntity(second);
        world.step();
        expect(rectOf(entityManager, root)[2]).toBe(SCREEN_WIDTH / 2);
    });

    test("scroll offsets are clamped and written back with the content size", () => {
        const list = entityManager.createEntity("list", [new UiScroll(), Object.assign(new UiSize(), {heightMode: "fixed", height: 2})]);
        const items = itemsOf(4);
        attachChildren(entityManager, root, [title, group, footer, list]);
        attachChildren(entityManager, list, items);
        componentOf(entityManager, list, UiScroll).scrollY = 10;
        world.step();
        const scroll = componentOf(entityManager, list, UiScroll);
        expect([scroll.scrollY, scroll.contentWidth, scroll.contentHeight]).toEqual([2, SCREEN_WIDTH, 4]);
        expect(rectOf(entityManager, items[2])[1]).toBe(4);
        const clip = componentOf(entityManager, items[0], UiRect);
        expect([clip.clipTop, clip.clipBottom]).toEqual([4, 6]);
    });

    test("a UiScroll with neither axis enabled stops the layout with an error naming the entity, under a scrolling parent too", () => {
        world.getOrCreateSystem(UiScrollLayoutSystem);
        const neither = {horizontalScrollEnabled: false, verticalScrollEnabled: false};
        const items = entityManager.createEntity("items", [Object.assign(new UiScroll(), neither)]);
        attachChildren(entityManager, root, [title, group, footer, items]);
        expect(() => world.step()).toThrow(`UiScroll on "items" (entity ${items}) has neither horizontalScrollEnabled nor verticalScrollEnabled`);

        Object.assign(componentOf(entityManager, items, UiScroll), {verticalScrollEnabled: true});
        const unnamed = entityManager.createEntity(undefined, [Object.assign(new UiScroll(), neither)]);
        attachChildren(entityManager, items, [unnamed]);
        expect(() => world.step()).toThrow(`UiScroll on entity ${unnamed} has neither horizontalScrollEnabled nor verticalScrollEnabled`);
    });

    test("a fit scroll list grows to its content until the scroll layout system installs the cap, and is laid out again under it at once", () => {
        const list = entityManager.createEntity("list", [new UiScroll(), new UiLayout()]);
        const items = itemsOf(9);
        attachChildren(entityManager, root, [title, group, footer, list]);
        attachChildren(entityManager, list, items);
        world.step();
        const rowsAboveList = 4;
        expect(rectOf(entityManager, list)[3]).toBe(items.length);
        world.getOrCreateSystem(UiScrollLayoutSystem);
        world.step();
        expect(rectOf(entityManager, list)[3]).toBe(SCREEN_HEIGHT - rowsAboveList);
        expect(componentOf(entityManager, list, UiScroll).contentHeight).toBe(items.length);
    });

    test("a screen that grows shrinks the overflow, pulls the scroll offset back and writes it to UiScroll", () => {
        const list = entityManager.createEntity("list", [new UiScroll(), Object.assign(new UiSize(), {heightMode: "fill"})]);
        const items = itemsOf(SCREEN_HEIGHT);
        attachChildren(entityManager, root, [title, group, footer, list]);
        attachChildren(entityManager, list, items);
        componentOf(entityManager, list, UiScroll).scrollY = SCREEN_HEIGHT;
        world.step();
        const fixedRows = 4;
        const scroll = componentOf(entityManager, list, UiScroll);
        expect(scroll.scrollY).toBe(fixedRows);
        componentOf(entityManager, camera, ScreenSize).y = SCREEN_HEIGHT + 1;
        world.step();
        expect(scroll.scrollY).toBe(fixedRows - 1);
        expect(rectOf(entityManager, items[SCREEN_HEIGHT - 1])[1]).toBe(SCREEN_HEIGHT);
    });
});
