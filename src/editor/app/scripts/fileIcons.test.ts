import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {NULL_ENTITY} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import {Color, insertRenderBackendMarker, TextColor} from "@jsengine/engine/rendering";
import {UI_COLOR_FIELD_SYSTEMS, UI_PICKER_SYSTEMS, UiBox, UiColorField, UiColorFieldState, UiFocus, UiImage, UiInteractable, UiPicker, UiPickerState, UiRect, UiScroll, UiText, UiTextField} from "@jsengine/engine/ui";
import {FileTypeIcons, FOLDER_FILE_TYPE} from "../../model/fileTypeIcons";
import {BUILT_IN_PICTURES_GROUP, FILE_ICONS_TITLE, pictureLabel, PROJECT_IMAGES_GROUP} from "../../model/fileTypeIconTexts";
import {BUILT_IN_PICTURES} from "../../model/fileTypePictures";
import {PREFAB_EXTENSION, SCENE_EXTENSION} from "../../model/projectFiles";
import {DialogTestWorld} from "./dialogTestWorld";
import {builtInPictureSprite} from "./fileIconPictures";
import {EditorAppFileIconsSystem} from "./fileIcons";
import {pictureChoicesOf} from "./fileIconsModal";
import {badgeBackgroundOf, iconRgbOf} from "./projectItemLook";
import {EditorAppPreferencesSystem} from "./preferences";

const CHOSEN_HEX = "#ff0000";
const CHOSEN_RGB = Color.hex("#ff0000");
const PICKER_HEX_TABS = 2;
const BOTH_DIALOGS = 2;
const PREFERENCES_ONLY = 1;
const PROJECT_IMAGE = "art/hero.png";

function rowPart(fileType: string, part: string): string {
    return `fileIcons.types.[${fileType}].${part}`;
}

describe("EditorAppFileIconsSystem (File Icons in the editor app's Preferences)", () => {
    let app: DialogTestWorld;

    beforeEach(() => {
        app = new DialogTestWorld(new MemoryPlatform(), [...UI_COLOR_FIELD_SYSTEMS, ...UI_PICKER_SYSTEMS, EditorAppPreferencesSystem, EditorAppFileIconsSystem]);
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

    test("the Preferences button opens a scrolling list of every file type with its preview, picture and colour", async () => {
        await openFileIcons();
        expect(app.shownTexts().includes(FILE_ICONS_TITLE)).toBe(true);
        const icons = app.project.fileIcons;
        for (const row of icons.rows()) {
            expect(app.component(app.named(rowPart(row.fileType, "previewText")), UiText).text).toBe(row.text);
            expect(app.component(app.named(rowPart(row.fileType, "picture")), UiText).text).toBe(pictureLabel(row.icon.picture));
            expect(app.component(app.named(rowPart(row.fileType, "color")), UiColorField).value).toBe(iconRgbOf(row.icon));
            expect(resetDisabled(row.fileType)).toBe(true);
        }
        expect(app.component(app.named(rowPart(SCENE_EXTENSION, "preview")), UiBox).background).toBe(badgeBackgroundOf(icons.iconOf(SCENE_EXTENSION)));
        const list = app.named("fileIcons.list");
        expect(app.component(list, UiScroll).contentHeight).toBeGreaterThan(app.component(list, UiRect).height);
    });

    test("the picture chooser lists the built-in icons, then the project's images", () => {
        const choices = pictureChoicesOf([PROJECT_IMAGE]);
        expect(choices.map(choice => choice.picture)).toEqual([...BUILT_IN_PICTURES, PROJECT_IMAGE]);
        expect([choices[0].item.group, choices.at(-1)?.item.group, choices.at(-1)?.item.label]).toEqual([BUILT_IN_PICTURES_GROUP, PROJECT_IMAGES_GROUP, PROJECT_IMAGE]);
    });

    test("a picture chosen in the row's chooser is stored and shown, and Reset puts the default back", async () => {
        await openFileIcons();
        const picture = app.named(rowPart(SCENE_EXTENSION, "picture"));
        expect(app.component(picture, UiPicker).items.length).toBe(BUILT_IN_PICTURES.length);
        await app.click(picture);
        expect(app.component(picture, UiPickerState).popup).not.toBe(NULL_ENTITY);
        await app.frame({type: "text", text: "star"});
        await app.press(Key.Enter);
        await app.settle();
        expect(app.project.fileIcons.iconOf(SCENE_EXTENSION).picture).toBe("star");
        expect(app.component(picture, UiText).text).toBe(pictureLabel("star"));
        expect(resetDisabled(SCENE_EXTENSION)).toBe(false);
        expect(new FileTypeIcons(() => app.project.storage).iconOf(SCENE_EXTENSION).picture).toBe("star");
        await app.click(app.named(rowPart(SCENE_EXTENSION, "reset")));
        expect([app.component(picture, UiText).text, resetDisabled(SCENE_EXTENSION)]).toEqual([pictureLabel("mountain"), true]);
    });

    test("in the window look the preview draws the tinted picture instead of the text", async () => {
        insertRenderBackendMarker(app.world, "pixels");
        app.project.ui.openDialog("fileIcons");
        await app.settle();
        const preview = app.named(rowPart(FOLDER_FILE_TYPE, "previewImage"));
        const icons = app.project.fileIcons;
        expect([app.component(preview, UiImage).image, app.component(preview, UiImage).tint]).toEqual([builtInPictureSprite("folder", "tree"), iconRgbOf(icons.iconOf(FOLDER_FILE_TYPE))]);
        expect(() => app.named(rowPart(FOLDER_FILE_TYPE, "previewText"))).toThrow();
        icons.setPicture(FOLDER_FILE_TYPE, "folder-open");
        await app.settle();
        expect(app.component(preview, UiImage).image).toBe(builtInPictureSprite("folder-open", "tree"));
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
        expect(app.project.fileIcons.iconOf(PREFAB_EXTENSION).color).toBe(CHOSEN_HEX);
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
        expect(app.world.resources.get(UiFocus).focused).toBe(app.named(rowPart(".level.json", "picture")));
        await app.click(app.named(rowPart(".level.json", "remove")));
        await app.settle();
        expect(app.project.fileIcons.has(".level.json")).toBe(false);
        expect(() => app.named(rowPart(".level.json", "remove"))).toThrow();
        app.project.fileIcons.add(".other");
        app.project.fileIcons.setPicture(".css", "star");
        await app.settle();
        await app.click(app.named("fileIcons.resetAll"));
        await app.settle();
        expect([app.project.fileIcons.has(".other"), app.project.fileIcons.isChanged(".css")]).toEqual([false, false]);
        expect(app.component(app.named(rowPart(".css", "picture")), UiText).text).toBe(pictureLabel("paintbrush"));
        await app.click(app.named("fileIcons.close"));
        expect(app.modalCount).toBe(PREFERENCES_ONLY);
    });
});
