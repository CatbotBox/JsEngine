import {describe, expect, test} from "../../testing/harness";
import {createUiTestWorld, labelled} from "../../testing/uiTestRig";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {UiFocusable} from "../input/uiFocusable";
import {WITHOUT_CANCEL} from "./uiHierarchyClose";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiPopup} from "./uiPopup";
import {closeUiPopup} from "./uiPopupClose";
import {UI_POPUP_SYSTEMS} from "./uiPopupDismissSystem";

const DISABLED = false;
const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;

describe("closing a popup spawned the way a prefab spawns it", () => {
    test("on its spawn frame, before its children are listed under it, every entity below it is destroyed, disabled ones too", () => {
        const {world, entityManager} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT);
        const anchor = entityManager.createEntity("anchor", [new UiInteractable(), new UiFocusable(), labelled("open")]);
        world.step();
        const popup = entityManager.createEntity("popup", [Object.assign(new UiPopup(), {anchor})]);
        const dialog = entityManager.createEntity("dialog", [new UiBox(), new UiLayout(), new Parent(popup)]);
        const confirm = entityManager.createEntity("confirm", [new UiInteractable(), new UiFocusable(), labelled("OK"), new Parent(dialog)]);
        const hint = entityManager.createEntity("hint", [labelled("hidden"), new Parent(dialog)]);
        entityManager.setEnabledState(hint, DISABLED);
        closeUiPopup(world, popup, WITHOUT_CANCEL);
        world.step();
        expect([anchor, popup, dialog, confirm, hint].map(entity => entityManager.exists(entity))).toEqual([true, false, false, false, false]);
    });
});
