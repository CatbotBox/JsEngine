import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {NULL_ENTITY, World} from "../../core";
import type {Entity, EntityManager} from "../../core";
import {UiPopup} from "./uiPopup";
import {descendantPopupsOf, isChainedBelow, popupChainRootOf} from "./uiPopupChain";

describe("popup chains", () => {
    let world: World;
    let entityManager: EntityManager;
    let names: Map<Entity, string>;

    function popup(name: string, parentPopup: Entity = NULL_ENTITY): Entity {
        const entity = entityManager.createEntity(name, [Object.assign(new UiPopup(), {parentPopup})]);
        names.set(entity, name);
        return entity;
    }

    function named(entities: readonly Entity[]): string[] {
        return entities.map(entity => names.get(entity) ?? String(entity));
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        entityManager = world.entityManager;
        names = new Map();
    });

    test("a chain's root is the popup with no parent popup above it", () => {
        const menu = popup("menu");
        const submenu = popup("submenu", menu);
        const leaf = popup("leaf", submenu);
        expect(named([popupChainRootOf(world, leaf), popupChainRootOf(world, submenu), popupChainRootOf(world, menu)])).toEqual(["menu", "menu", "menu"]);
        expect([isChainedBelow(world, leaf, menu), isChainedBelow(world, menu, leaf), isChainedBelow(world, menu, menu)]).toEqual([true, false, false]);
    });

    test("descendants come deepest first and leave out the popup itself and popups of other chains", () => {
        const menu = popup("menu");
        const submenu = popup("submenu", menu);
        popup("other");
        const leaf = popup("leaf", submenu);
        const sibling = popup("sibling", menu);
        expect(named(descendantPopupsOf(world, menu))).toEqual(["leaf", "submenu", "sibling"]);
        expect(named(descendantPopupsOf(world, submenu))).toEqual(["leaf"]);
        expect([descendantPopupsOf(world, leaf), descendantPopupsOf(world, sibling), descendantPopupsOf(world, NULL_ENTITY)]).toEqual([[], [], []]);
    });

    test("a parent popup that is gone ends the chain where it was", () => {
        const menu = popup("menu");
        const submenu = popup("submenu", menu);
        const leaf = popup("leaf", submenu);
        entityManager.destroyEntity(submenu);
        expect([names.get(popupChainRootOf(world, leaf)), isChainedBelow(world, leaf, menu), descendantPopupsOf(world, menu)]).toEqual(["leaf", false, []]);
    });

    test("popups that name each other as parents end every walk instead of looping", () => {
        const first = popup("first");
        const second = popup("second", first);
        entityManager.getComponent<UiPopup>(first, UiPopup)!.parentPopup = second;
        expect(names.has(popupChainRootOf(world, first))).toBe(true);
        expect(named(descendantPopupsOf(world, first))).toEqual(["second"]);
        expect(isChainedBelow(world, first, second)).toBe(true);
    });
});
