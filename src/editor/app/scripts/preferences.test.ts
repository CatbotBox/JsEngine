import {afterEach, beforeEach, describe, expect, MemoryPlatform, RescalableFakeTextMetrics, test} from "@jsengine/engine/testing";
import {Key} from "@jsengine/engine/input";
import {COLUMN_METRICS, UiDisplaySettings, UiDropdown, UiInteractable, UiLayoutHooks, UiRect, UiText, UiTextField, wrapTextLines} from "@jsengine/engine/ui";
import type {UiTextMetrics} from "@jsengine/engine/ui";
import {DISPLAY_NAME_STORAGE_KEY} from "../../model/displayName";
import {SNAP_WAITING_NOTE} from "../../model/preferencesTexts";
import {uiScaleChoiceIndex, UI_SCALE_STORAGE_KEY} from "../../model/uiScaleChoices";
import {zoomSettingsText} from "../../project/windowZoom";
import {DialogTestWorld} from "./dialogTestWorld";
import {editorAppStorageOf} from "./editorAppStorage";
import {EditorAppPreferencesSystem} from "./preferences";

const STORED_SCALE = 1.5;
const CHOSEN_SCALE = 1.25;
const CHOSEN_ROTATE_STEP = 45;
const DOUBLED_ADVANCES = 2;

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

    test("dialog notes wrap in layout, so they rewrap when the text metrics change", async () => {
        app.project.ui.openDialog("preferences");
        await app.settle();
        const note = app.named("preferences.uiScaleNote");
        const linesUnder = (metrics: UiTextMetrics) => wrapTextLines(app.component(note, UiText).text, app.component(note, UiRect).width, metrics).length;
        expect(app.component(note, UiRect).height).toBe(linesUnder(COLUMN_METRICS));
        const metrics = new RescalableFakeTextMetrics();
        metrics.rescale(DOUBLED_ADVANCES);
        app.world.resources.getOrCreate(UiLayoutHooks).text = metrics;
        await app.settle();
        expect(app.component(note, UiRect).height).toBe(linesUnder(metrics));
        expect(linesUnder(metrics)).toBeGreaterThan(linesUnder(COLUMN_METRICS));
    });

    test("the display name field stores the name without a workspace and sets it on the workspace once one is open", async () => {
        app.project.ui.openDialog("preferences");
        await app.settle();
        await app.typeAndSubmit(app.named("preferences.displayName"), "  Annie ");
        expect(app.project.storage.read(DISPLAY_NAME_STORAGE_KEY)).toBe("Annie");
        await app.press(Key.Escape);
        const workspace = await app.openWorkspace();
        expect(workspace.displayName).toBe("Annie");
        app.project.ui.openDialog("preferences");
        await app.settle();
        expect(app.component(app.named("preferences.displayName"), UiTextField).text).toBe("Annie");
        await app.typeAndSubmit(app.named("preferences.displayName"), "Bea");
        expect([workspace.displayName, app.project.storage.read(DISPLAY_NAME_STORAGE_KEY)]).toEqual(["Bea", "Bea"]);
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
