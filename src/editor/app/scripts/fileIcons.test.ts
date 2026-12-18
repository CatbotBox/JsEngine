import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {NULL_ENTITY} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {UI_COLOR_FIELD_SYSTEMS, UiBox, UiColorField, UiColorFieldState, UiFocus, UiInteractable, UiRect, UiScroll, UiText, UiTextField} from "@jsengine/engine/ui";
import {FileTypeIcons, FOLDER_FILE_TYPE} from "../../model/fileTypeIcons";
import {FILE_ICONS_TITLE} from "../../model/fileTypeIconTexts";
import {PREFAB_EXTENSION, SCENE_EXTENSION} from "../../model/projectFiles";
import {DialogTestWorld} from "./dialogTestWorld";
import {EditorAppFileIconsSystem} from "./fileIcons";
import {EditorAppPreferencesSystem} from "./preferences";

const CHOSEN_HEX = "#ff0000";
const CHOSEN_RGB = 0xff0000;
const PICKER_HEX_TABS = 2;
const BOTH_DIALOGS = 2;
const PREFERENCES_ONLY = 1;

function rowPart(fileType: string, part: string): string {
    return `fileIcons.types.[${fileType}].${part}`;
}

describe("EditorAppFileIconsSystem (File Icons in the editor app's Preferences)", () => {
    let app: DialogTestWorld;

    beforeEach(() => {
        app = new DialogTestWorld(new MemoryPlatform(), [...UI_COLOR_FIELD_SYSTEMS, EditorAppPreferencesSystem, EditorAppFileIconsSystem]);
    });

    afterEach(() => app.dispose());

    async function openFileIcons(): Promise<void> {
        app.project.ui.openDialog("preferences");
        await app.settle();
        await app.click(app.named("preferences.fileIcons"));
        await app.settle();
    }

    function resetDisabled(fileType: string): boolean {
        return app.component(app.named(rowPart(fileType, "reset")), UiInteractable).disabled;
    }

    test("the Preferences button opens a scrolling list of every file type with its badge, text and colour", async () => {
        await openFileIcons();
        expect(app.shownTexts().includes(FILE_ICONS_TITLE)).toBe(true);
        const icons = app.project.fileIcons;
        for (const row of icons.rows()) {
            expect(app.component(app.named(rowPart(row.fileType, "previewText")), UiText).text).toBe(row.icon.text);
            expect(app.component(app.named(rowPart(row.fileType, "text")), UiTextField).text).toBe(row.icon.text);
            expect(resetDisabled(row.fileType)).toBe(true);
        }
        const list = app.named("fileIcons.list");
        expect(app.component(list, UiScroll).contentHeight).toBeGreaterThan(app.component(list, UiRect).height);
    });

    test("typed badge text applies on Enter and on leaving the field, is stored, and Reset puts the default back", async () => {
        await openFileIcons();
        await app.typeAndSubmit(app.named(rowPart(SCENE_EXTENSION, "text")), "TYPE");
        expect(app.component(app.named(rowPart(SCENE_EXTENSION, "previewText")), UiText).text).toBe("TYPE");
        expect(resetDisabled(SCENE_EXTENSION)).toBe(false);
        expect(new FileTypeIcons(() => app.project.storage).iconOf(SCENE_EXTENSION).text).toBe("TYPE");
        await app.focus(app.named(rowPart(FOLDER_FILE_TYPE, "text")));
        await app.frame({type: "text", text: "FLD"});
        await app.focus(app.named("fileIcons.close"));
        expect(app.project.fileIcons.iconOf(FOLDER_FILE_TYPE).text).toBe("FLD");
        await app.click(app.named(rowPart(SCENE_EXTENSION, "reset")));
        expect([app.component(app.named(rowPart(SCENE_EXTENSION, "text")), UiTextField).text, resetDisabled(SCENE_EXTENSION)]).toEqual(["SCN", true]);
    });

    test("a colour picked in the row's colour field recolours the badge preview", async () => {
        await openFileIcons();
        const color = app.named(rowPart(PREFAB_EXTENSION, "color"));
        await app.click(color);
        expect(app.component(color, UiColorFieldState).popup).not.toBe(NULL_ENTITY);
        for (let tab = 0; tab < PICKER_HEX_TABS; tab++) await app.press(Key.Tab);
        await app.frame({type: "text", text: CHOSEN_HEX});
        await app.press(Key.Enter);
        expect(app.component(color, UiColorField).value).toBe(CHOSEN_RGB);
        expect(app.project.fileIcons.iconOf(PREFAB_EXTENSION).background).toBe(CHOSEN_HEX);
        expect(app.component(app.named(rowPart(PREFAB_EXTENSION, "preview")), UiBox).background).toBe(TextColor.packedRgb(CHOSEN_RGB));
        await app.click(color);
        await app.press(Key.Escape);
        expect([app.component(color, UiColorFieldState).popup, app.modalCount]).toEqual([NULL_ENTITY, BOTH_DIALOGS]);
    });

    test("Add file type checks the suffix, lists a new type that can be removed, and Reset All goes back to the defaults", async () => {
        await openFileIcons();
        const suffix = app.named("fileIcons.addSuffix");
        await app.typeAndSubmit(suffix, "txt");
        expect(app.component(app.named("fileIcons.addProblem"), UiText).text).toBe(app.project.fileIcons.addProblem("txt"));
        app.component(suffix, UiTextField).text = "";
        await app.typeAndSubmit(suffix, ".json");
        expect(app.component(app.named("fileIcons.addProblem"), UiText).text).toBe(app.project.fileIcons.addProblem(".json"));
        app.component(suffix, UiTextField).text = "";
        await app.frame({type: "text", text: ".level.json"});
        await app.click(app.named("fileIcons.add"));
        await app.settle();
        expect(app.project.fileIcons.fileTypeOfPath("one.level.json")).toBe(".level.json");
        expect(app.component(app.named(rowPart(".level.json", "previewText")), UiText).text).toBe("LEVE");
        expect(app.world.resources.get(UiFocus).focused).toBe(app.named(rowPart(".level.json", "text")));
        await app.click(app.named(rowPart(".level.json", "remove")));
        await app.settle();
        expect(app.project.fileIcons.has(".level.json")).toBe(false);
        expect(() => app.named(rowPart(".level.json", "remove"))).toThrow();
        app.project.fileIcons.add(".other");
        app.project.fileIcons.setText(".css", "STYL");
        await app.settle();
        await app.click(app.named("fileIcons.resetAll"));
        await app.settle();
        expect([app.project.fileIcons.has(".other"), app.project.fileIcons.isChanged(".css")]).toEqual([false, false]);
        expect(app.component(app.named(rowPart(".css", "text")), UiTextField).text).toBe("CSS");
        await app.click(app.named("fileIcons.close"));
        expect(app.modalCount).toBe(PREFERENCES_ONLY);
    });
});
