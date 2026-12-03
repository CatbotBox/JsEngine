import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Camera} from "../../rendering/camera";
import {ComponentType} from "../../core/componentType";
import {ScreenSize} from "../../rendering/screenSize";
import {untrackedComponentOf} from "../../scene/sceneHierarchy";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiLayout} from "./uiLayout";
import {UiLayoutHooks} from "./uiLayoutHooks";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiRect} from "./uiRect";
import {UiScale} from "./uiScale";
import {UiScroll} from "./uiScroll";
import {UiScrollLayoutSystem} from "./uiScrollLayoutSystem";
import {UiSize} from "./uiSize";
import {UiSortOrder} from "./uiSortOrder";
import {UiText} from "./uiText";
import {UiTreeIndex} from "./uiTreeIndex";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const TAMPERED_X = 999;
const ENABLED = true;
const DISABLED = false;

interface RectValues {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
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

function row(gap: number): UiLayout {
    const layout = new UiLayout();
    layout.direction = "row";
    layout.gap = gap;
    layout.align = "start";
    return layout;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    const ordered = new Children(...children);
    if (entityManager.hasComponent(parent, Children)) entityManager.setComponent(parent, ordered);
    else entityManager.addComponent(parent, ordered);
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function rectOf(entityManager: EntityManager, entity: Entity): RectValues {
    const rect = component(entityManager, entity, UiRect);
    return {x: rect.x, y: rect.y, width: rect.width, height: rect.height};
}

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

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiLayoutSystem);
        entityManager = world.entityManager;
        camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        root = entityManager.createEntity("root", [new UiLayout()]);
        title = entityManager.createEntity("title", [text("Settings")]);
        group = entityManager.createEntity("group", [row(1)]);
        left = entityManager.createEntity("left", [text("abc")]);
        right = entityManager.createEntity("right", [text("de\nfg")]);
        footer = entityManager.createEntity("footer", [text("ok")]);
        attach(entityManager, root, [title, group, footer]);
        attach(entityManager, group, [left, right]);
    });

    test("UI node components add UiRect", () => {
        const sized = entityManager.createEntity("sized", [new UiSize()]);
        const scrolled = entityManager.createEntity("scrolled", [new UiScroll()]);
        expect(entityManager.hasComponent(sized, UiRect)).toBe(true);
        expect(entityManager.hasComponent(scrolled, UiRect)).toBe(true);
        expect(entityManager.hasComponent(title, UiRect)).toBe(true);
    });

    test("a root covers the camera's screen and lays out its column, nested rows included", () => {
        world.step();
        expect(rectOf(entityManager, root)).toEqual({x: 0, y: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT});
        expect(rectOf(entityManager, title)).toEqual({x: 0, y: 0, width: SCREEN_WIDTH, height: 1});
        expect(rectOf(entityManager, group)).toEqual({x: 0, y: 1, width: SCREEN_WIDTH, height: 2});
        expect(rectOf(entityManager, left)).toEqual({x: 0, y: 1, width: 3, height: 1});
        expect(rectOf(entityManager, right)).toEqual({x: 4, y: 1, width: 2, height: 2});
        expect(rectOf(entityManager, footer)).toEqual({x: 0, y: 3, width: SCREEN_WIDTH, height: 1});
        const clip = component(entityManager, right, UiRect);
        expect([clip.clipLeft, clip.clipTop, clip.clipRight, clip.clipBottom]).toEqual([0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]);
    });

    test("installed text metrics lay text out by their advances, again when their version changes, and columns return without them", () => {
        const firstAdvance = 0.5, secondAdvance = 2;
        let advance = firstAdvance;
        const metrics = {advanceOf: () => advance, caretUnits: firstAdvance, version: 1};
        const leftWidth = () => rectOf(entityManager, left).width;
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
        attach(entityManager, root, [title, group, footer, list]);
        component(entityManager, list, UiScroll).scrollY = 10;
        world.step();
        expect(component(entityManager, list, UiScroll).scrollY).toBe(0);
        world.step();
        component(entityManager, footer, UiRect).x = TAMPERED_X;
        world.step();
        world.step();
        expect(rectOf(entityManager, footer).x).toBe(TAMPERED_X);
    });

    test("changing a text lays the tree out again", () => {
        world.step();
        component(entityManager, footer, UiRect).x = TAMPERED_X;
        component(entityManager, right, UiText).text = "de\nfg\nhi";
        world.step();
        expect(rectOf(entityManager, footer)).toEqual({x: 0, y: 4, width: SCREEN_WIDTH, height: 1});
    });

    test("changing the camera's screen size lays the tree out again", () => {
        world.step();
        component(entityManager, camera, ScreenSize).x = SCREEN_WIDTH * 2;
        world.step();
        expect(rectOf(entityManager, root).width).toBe(SCREEN_WIDTH * 2);
        expect(rectOf(entityManager, footer).width).toBe(SCREEN_WIDTH * 2);
    });

    test("a screen size written without change tracking, as the backends' camera sizing does, lays the tree out again", () => {
        world.step();
        untrackedComponentOf<ScreenSize>(world, camera, ComponentType.of(ScreenSize))!.y = SCREEN_HEIGHT * 2;
        world.step();
        expect(rectOf(entityManager, root).height).toBe(SCREEN_HEIGHT * 2);
    });

    test("a root's scale divides the screen into UI units", () => {
        entityManager.addComponent(root, scaled(2));
        world.step();
        expect(rectOf(entityManager, root)).toEqual({x: 0, y: 0, width: SCREEN_WIDTH / 2, height: SCREEN_HEIGHT / 2});
    });

    test("a disabled child is skipped with its subtree and enabling it brings it back", () => {
        world.step();
        entityManager.setEnabledState(group, DISABLED);
        world.step();
        expect(rectOf(entityManager, footer).y).toBe(1);
        expect(world.resources.get(UiTreeIndex).entities).toEqual([root, title, footer]);
        entityManager.setEnabledState(group, ENABLED);
        world.step();
        expect(rectOf(entityManager, footer).y).toBe(3);
    });

    test("a destroyed node lays the tree out again without it", () => {
        world.step();
        entityManager.destroyEntity(title);
        world.step();
        expect(rectOf(entityManager, group).y).toBe(0);
        expect(rectOf(entityManager, footer).y).toBe(2);
    });

    test("a child without UiRect takes no space and a UI node under it starts a root of its own", () => {
        const plain = entityManager.createEntity("plain");
        const detached = entityManager.createEntity("detached", [text("detached")]);
        attach(entityManager, root, [title, plain, group, footer]);
        attach(entityManager, plain, [detached]);
        world.step();
        const index = world.resources.get(UiTreeIndex);
        expect(index.roots.map(rootIndex => index.entities[rootIndex])).toEqual([root, detached]);
        expect(rectOf(entityManager, detached)).toEqual({x: 0, y: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT});
        expect(rectOf(entityManager, footer).y).toBe(3);
    });

    test("without exactly one enabled camera the layout waits and runs once there is one", () => {
        entityManager.setEnabledState(camera, DISABLED);
        world.step();
        expect(rectOf(entityManager, root).width).toBe(0);
        entityManager.setEnabledState(camera, ENABLED);
        world.step();
        expect(rectOf(entityManager, root).width).toBe(SCREEN_WIDTH);
        const second = entityManager.createEntity("second camera", [new Camera()]);
        entityManager.addComponent(root, scaled(2));
        world.step();
        expect(rectOf(entityManager, root).width).toBe(SCREEN_WIDTH);
        entityManager.destroyEntity(second);
        world.step();
        expect(rectOf(entityManager, root).width).toBe(SCREEN_WIDTH / 2);
    });

    test("roots lay out in sort order and each covers the screen", () => {
        const overlay = entityManager.createEntity("overlay", [new UiLayout(), sortedAt(-1)]);
        world.step();
        const index = world.resources.get(UiTreeIndex);
        expect(index.roots.map(rootIndex => index.entities[rootIndex])).toEqual([overlay, root]);
        expect(rectOf(entityManager, overlay)).toEqual({x: 0, y: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT});
    });

    test("scroll offsets are clamped and written back with the content size", () => {
        const list = entityManager.createEntity("list", [new UiScroll(), new UiSize()]);
        const size = component(entityManager, list, UiSize);
        size.heightMode = "fixed";
        size.height = 2;
        const items = [text("one"), text("two"), text("three"), text("four")].map(item => entityManager.createEntity("item", [item]));
        attach(entityManager, root, [title, group, footer, list]);
        attach(entityManager, list, items);
        component(entityManager, list, UiScroll).scrollY = 10;
        world.step();
        const scroll = component(entityManager, list, UiScroll);
        expect([scroll.scrollY, scroll.contentWidth, scroll.contentHeight]).toEqual([2, SCREEN_WIDTH, 4]);
        expect(rectOf(entityManager, items[2]).y).toBe(4);
        const clip = component(entityManager, items[0], UiRect);
        expect([clip.clipTop, clip.clipBottom]).toEqual([4, 6]);
    });

    test("a UiScroll with neither axis enabled stops the layout with an error naming the entity, under a scrolling parent too", () => {
        world.getOrCreateSystem(UiScrollLayoutSystem);
        const neither = {horizontalScrollEnabled: false, verticalScrollEnabled: false};
        const items = entityManager.createEntity("items", [Object.assign(new UiScroll(), neither)]);
        attach(entityManager, root, [title, group, footer, items]);
        expect(() => world.step()).toThrow(`UiScroll on "items" (entity ${items}) has neither horizontalScrollEnabled nor verticalScrollEnabled`);

        Object.assign(component(entityManager, items, UiScroll), {verticalScrollEnabled: true});
        const unnamed = entityManager.createEntity(undefined, [Object.assign(new UiScroll(), neither)]);
        attach(entityManager, items, [unnamed]);
        expect(() => world.step()).toThrow(`UiScroll on entity ${unnamed} has neither horizontalScrollEnabled nor verticalScrollEnabled`);
    });

    test("a fit scroll list grows to its content until the scroll layout system installs the cap, and is laid out again under it at once", () => {
        const list = entityManager.createEntity("list", [new UiScroll(), new UiLayout()]);
        const items = [text("one"), text("two"), text("three"), text("four"), text("five"), text("six"), text("seven"), text("eight"), text("nine")]
            .map(item => entityManager.createEntity("item", [item]));
        attach(entityManager, root, [title, group, footer, list]);
        attach(entityManager, list, items);
        world.step();
        const rowsAboveList = 4;
        expect(rectOf(entityManager, list).height).toBe(items.length);
        world.getOrCreateSystem(UiScrollLayoutSystem);
        world.step();
        expect(rectOf(entityManager, list).height).toBe(SCREEN_HEIGHT - rowsAboveList);
        expect(component(entityManager, list, UiScroll).contentHeight).toBe(items.length);
    });

    test("a screen that grows shrinks the overflow, pulls the scroll offset back and writes it to UiScroll", () => {
        const list = entityManager.createEntity("list", [new UiScroll(), new UiSize()]);
        component(entityManager, list, UiSize).heightMode = "fill";
        const items: Entity[] = [];
        for (let i = 0; i < SCREEN_HEIGHT; i++) items.push(entityManager.createEntity("item", [text(`item ${i}`)]));
        attach(entityManager, root, [title, group, footer, list]);
        attach(entityManager, list, items);
        component(entityManager, list, UiScroll).scrollY = SCREEN_HEIGHT;
        world.step();
        const fixedRows = 4;
        const scroll = component(entityManager, list, UiScroll);
        expect(scroll.scrollY).toBe(fixedRows);
        component(entityManager, camera, ScreenSize).y = SCREEN_HEIGHT + 1;
        world.step();
        expect(scroll.scrollY).toBe(fixedRows - 1);
        expect(rectOf(entityManager, items[SCREEN_HEIGHT - 1]).y).toBe(SCREEN_HEIGHT);
    });
});
