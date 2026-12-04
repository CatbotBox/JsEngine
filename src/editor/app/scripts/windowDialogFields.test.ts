import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker, TextColor} from "@jsengine/engine/rendering";
import {UiButton, UiRect} from "@jsengine/engine/ui";
import type {SavePathOptions} from "../../model/editorPrompts";
import {DialogTestWorld} from "./dialogTestWorld";
import {editorAppLookOf} from "./editorAppLook";
import {EDITOR_CSS_COLORS as css, EDITOR_CSS_RULE_COLORS} from "./editorCssColors";
import {WINDOW_SPACING} from "./editorCssSpacing";
import {EditorAppPreferencesSystem} from "./preferences";
import {EditorAppSavePathPromptSystem} from "./savePathPrompt";

const OPTIONS: SavePathOptions = {
    title: "Save scene as",
    folders: ["", "scenes"],
    folder: "scenes",
    name: "untitled",
    extension: ".scene.json",
    rootLabel: "Game",
    confirmText: "Save",
    validate: () => undefined,
};

interface Placed {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly bottom: number;
}

describe("dialog fields in the window look (labels above full-width controls, as the DOM's .editor-modal-field)", () => {
    let app: DialogTestWorld;

    function placed(entity: Entity): Placed {
        const rect = app.component(entity, UiRect);
        return {x: rect.x, y: rect.y, width: rect.width, bottom: rect.y + rect.height};
    }

    function openSavePath(backend: "pixels" | "cells"): Promise<void> {
        app = new DialogTestWorld(new MemoryPlatform(), [EditorAppSavePathPromptSystem]);
        insertRenderBackendMarker(app.world, backend);
        void app.project.prompts.askForSavePath(OPTIONS);
        return app.settle();
    }

    afterEach(() => app.dispose());

    test("Save As stacks Folder and Name above controls as wide as the DOM dialog's content, the extension after the name", async () => {
        await openSavePath("pixels");
        const folderLabel = placed(app.named("savePathPrompt.folderLabel")), folder = placed(app.named("savePathPrompt.folder"));
        const nameLabel = placed(app.named("savePathPrompt.nameLabel")), name = placed(app.named("savePathPrompt.name")), extension = placed(app.named("savePathPrompt.extension"));
        expect([folderLabel.x, folder.y >= folderLabel.bottom, folder.width]).toEqual([folder.x, true, WINDOW_SPACING.modalWidth]);
        expect([nameLabel.x, name.y >= nameLabel.bottom, name.x + name.width <= extension.x, extension.x + extension.width]).toEqual([name.x, true, true, name.x + WINDOW_SPACING.modalWidth]);
    });

    test("the cells look keeps its labels beside the controls", async () => {
        await openSavePath("cells");
        const folderLabel = placed(app.named("savePathPrompt.folderLabel")), folder = placed(app.named("savePathPrompt.folder"));
        expect([folderLabel.y >= folder.y && folderLabel.bottom <= folder.bottom, folder.x > folderLabel.x]).toEqual([true, true]);
    });

    test("Preferences closes with the DOM's primary button, accent-bordered on the primary blue; the cells look keeps a plain button", async () => {
        app = new DialogTestWorld(new MemoryPlatform(), [EditorAppPreferencesSystem]);
        insertRenderBackendMarker(app.world, "pixels");
        app.project.ui.openDialog("preferences");
        await app.settle();
        const close = app.component(app.named("preferences.close"), UiButton);
        expect([close.background, close.borderColor, editorAppLookOf(app.world).primaryButtonOrNone?.background]).toEqual([EDITOR_CSS_RULE_COLORS.primaryButtonBackground, css.accent, EDITOR_CSS_RULE_COLORS.primaryButtonBackground]);
        app.dispose();
        app = new DialogTestWorld(new MemoryPlatform(), [EditorAppPreferencesSystem]);
        insertRenderBackendMarker(app.world, "cells");
        app.project.ui.openDialog("preferences");
        await app.settle();
        expect(app.component(app.named("preferences.close"), UiButton).background).toBe(TextColor.DEFAULT);
    });

    test("Preferences stacks each label above its select, and its notes span the same width", async () => {
        app = new DialogTestWorld(new MemoryPlatform(), [EditorAppPreferencesSystem]);
        insertRenderBackendMarker(app.world, "pixels");
        app.project.ui.openDialog("preferences");
        await app.settle();
        const label = placed(app.named("preferences.uiScaleLabel")), scale = placed(app.named("preferences.uiScale")), note = placed(app.named("preferences.uiScaleNote"));
        expect([label.x, scale.y >= label.bottom, scale.width, note.width]).toEqual([scale.x, true, WINDOW_SPACING.modalWidth, WINDOW_SPACING.modalWidth]);
    });
});
