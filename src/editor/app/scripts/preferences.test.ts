import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key} from "@jsengine/engine/input";
import {UiDisplaySettings, UiDropdown, UiInteractable} from "@jsengine/engine/ui";
import {SNAP_WAITING_NOTE} from "../../model/preferencesTexts";
import {uiScaleChoiceIndex, UI_SCALE_STORAGE_KEY} from "../../model/uiScaleChoices";
import {zoomSettingsText} from "../../project/windowZoom";
import {DialogTestWorld} from "./dialogTestWorld";
import {editorAppStorageOf} from "./editorAppStorage";
import {EditorAppPreferencesSystem} from "./preferences";

const STORED_SCALE = 1.5;
const CHOSEN_SCALE = 1.25;
const CHOSEN_ROTATE_STEP = 45;

describe("EditorAppPreferencesSystem (Preferences in the editor app)", () => {
    let app: DialogTestWorld;

    beforeEach(() => {
        app = new DialogTestWorld(new MemoryPlatform(), [EditorAppPreferencesSystem]);
    });

    afterEach(() => app.dispose());

    test("the stored UI scale applies at start, and choosing another scales the UI and is stored", async () => {
        const storage = editorAppStorageOf(app.world);
        storage.write(UI_SCALE_STORAGE_KEY, zoomSettingsText(STORED_SCALE));
        await app.settle();
        expect(app.world.resources.get(UiDisplaySettings).scale).toBe(STORED_SCALE);
        app.project.ui.openDialog("preferences");
        await app.settle();
        const scale = app.named("preferences.uiScale");
        expect(app.component(scale, UiDropdown).selected).toBe(uiScaleChoiceIndex(STORED_SCALE));
        expect(app.shownTexts().includes(SNAP_WAITING_NOTE)).toBe(true);
        await app.pickDropdownOption(scale, uiScaleChoiceIndex(CHOSEN_SCALE));
        expect([app.world.resources.get(UiDisplaySettings).scale, storage.read(UI_SCALE_STORAGE_KEY)]).toEqual([CHOSEN_SCALE, zoomSettingsText(CHOSEN_SCALE)]);
        await app.press(Key.Escape);
        expect(app.modalCount).toBe(0);
    });

    test("with a workspace the snap steps are listed per kind and choosing one sets it on the workspace", async () => {
        const workspace = await app.openWorkspace();
        app.project.ui.openDialog("preferences");
        await app.settle();
        const rotate = app.named("preferences.rotateDegrees");
        const steps = app.component(rotate, UiDropdown).options;
        await app.pickDropdownOption(rotate, steps.indexOf(`${CHOSEN_ROTATE_STEP}°`));
        expect(workspace.snapSteps.rotateDegrees).toBe(CHOSEN_ROTATE_STEP);
        expect(app.component(app.named("preferences.uiScale"), UiInteractable).disabled).toBe(false);
        await app.click(app.named("preferences.close"));
        expect(app.modalCount).toBe(0);
    });
});
