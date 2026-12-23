import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Camera} from "../../rendering/camera";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {UiFocusable} from "../input/uiFocusable";
import {WITHOUT_CANCEL} from "./uiHierarchyClose";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiModal} from "./uiModal";
import {closeUiModal} from "./uiModalClose";
import {UI_MODAL_SYSTEMS} from "./uiModalSystem";
import {UiPopup} from "./uiPopup";
import {closeUiPopup} from "./uiPopupClose";
import {UI_POPUP_SYSTEMS} from "./uiPopupDismissSystem";
import {UiText} from "../node/uiText";

const DISABLED = false;

describe("closing a UI root spawned the way a prefab spawns it", () => {
    let world: World;
    let entityManager: EntityManager;

    function linked(name: string, parent: Entity, components: readonly Component[]): Entity {
        return entityManager.createEntity(name, [...components, new Parent(parent)]);
    }

    function spawnedBelow(root: Entity): Entity[] {
        const dialog = linked("dialog", root, [new UiBox(), new UiLayout()]);
        const question = linked("question", dialog, [Object.assign(new UiText(), {text: "Reset?"})]);
        const confirm = linked("confirm", dialog, [new UiInteractable(), new UiFocusable(), Object.assign(new UiText(), {text: "OK"})]);
        const hint = linked("hint", dialog, [Object.assign(new UiText(), {text: "hidden"})]);
        entityManager.setEnabledState(hint, DISABLED);
        return [dialog, question, confirm, hint];
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_MODAL_SYSTEMS]);
        entityManager = world.entityManager;
        entityManager.createEntity("camera", [new Camera()]);
        world.step();
    });

    test("closing a modal on its spawn frame, before its children are listed under it, destroys every entity below it", () => {
        const modal = entityManager.createEntity("modal", [new UiModal()]);
        const below = spawnedBelow(modal);
        closeUiModal(world, modal, WITHOUT_CANCEL);
        world.step();
        expect([modal, ...below].filter(entity => entityManager.exists(entity))).toEqual([]);
    });

    test("closing a popup on its spawn frame, before its children are listed under it, destroys every entity below it", () => {
        const anchor = entityManager.createEntity("anchor", [new UiInteractable(), new UiFocusable(), Object.assign(new UiText(), {text: "open"})]);
        world.step();
        const popup = entityManager.createEntity("popup", [Object.assign(new UiPopup(), {anchor})]);
        const below = spawnedBelow(popup);
        closeUiPopup(world, popup, WITHOUT_CANCEL);
        world.step();
        expect([popup, ...below].filter(entity => entityManager.exists(entity))).toEqual([]);
        expect(entityManager.exists(anchor)).toBe(true);
    });
});
