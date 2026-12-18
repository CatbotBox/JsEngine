import {describe, expect, test} from "../../engine/testing/harness";
import {BLUEPRINT_FILE_SUFFIX} from "../../engine/project/projectManifest";
import {builtInFileTypes, FILE_TYPE_ICONS_STORAGE_KEY, FileTypeIcons, FOLDER_FILE_TYPE, OTHER_FILE_TYPE} from "./fileTypeIcons";
import {isBuiltInPicture, pictureOf} from "./fileTypePictures";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {PROJECT_FILE_KIND_TITLES, SCENE_EXTENSION} from "./projectFiles";
import type {ProjectFileKind} from "./projectFiles";

const RED = "#ff0000";
const BLUE = "#0000ff";
const HERO_IMAGE = "art/hero.png";

function iconsOn(storage: MemoryEditorStorage): FileTypeIcons {
    return new FileTypeIcons(() => storage);
}

describe("file type icons", () => {
    test("every default is a built-in picture with its own colour, and every project file kind has its own picture", () => {
        const icons = iconsOn(new MemoryEditorStorage());
        const defaults = builtInFileTypes().map(fileType => icons.iconOf(fileType));
        expect(defaults.every(icon => isBuiltInPicture(icon.picture))).toBe(true);
        const paths: Readonly<Record<ProjectFileKind, string>> = {
            scene: "a.scene.json", prefab: "a.prefab.json", dataAsset: "a.asset.json", mesh: "a.obj", image: "a.png", pattern: "a.pattern.json",
            spriteAnimation: "a.spriteanim.json", textAnimation: "a.textanim.json", audio: "a.wav", curve: "a.curve.json", blueprint: "a.blueprint.json", code: "a.ts", other: "a.bin",
        };
        const kinds = Object.keys(PROJECT_FILE_KIND_TITLES) as ProjectFileKind[];
        expect(new Set(kinds.map(kind => icons.iconOfPath(paths[kind]).picture)).size).toBe(kinds.length);
        const groups = ["a.ts", "a.json", "a.md", "a.txt", "a.wgsl", "a.css", "a.html", "a.png", "a.wav", "a.obj", "a.mtl", "a.clip.json", "a.blueprint.json", "x", "folder"];
        const colors = groups.map(path => path === "folder" ? icons.iconOf(FOLDER_FILE_TYPE).color : icons.iconOfPath(path).color);
        expect(new Set(colors).size).toBe(colors.length);
        expect(["a.ts", "a.js", "a.json", "a.md", "a.wgsl", "a.css", "a.html"].map(path => icons.iconOfPath(path).picture))
            .toEqual(["file-code", "file-code", "file-json", "file-text", "cpu", "paintbrush", "code-xml"]);
    });

    test("a path takes the longest matching suffix in any case; folders and unknown files take their own pictures", () => {
        const icons = iconsOn(new MemoryEditorStorage());
        expect(icons.fileTypeOfPath("art/Hero.Blueprint.JSON")).toBe(BLUEPRINT_FILE_SUFFIX);
        expect(icons.iconOfPath("x.blueprint.json").picture).toBe("workflow");
        expect(icons.fileTypeOfPath("scenes/main.scene.json")).toBe(SCENE_EXTENSION);
        expect(icons.iconOfPath("scenes/main.scene.json").picture).toBe("mountain");
        expect(icons.fileTypeOfPath("settings.json")).toBe(".json");
        expect(icons.fileTypeOfPath("data.bin")).toBe(OTHER_FILE_TYPE);
        expect(icons.iconOfItem({path: "art", kind: "folder"})).toEqual({picture: "folder", color: icons.iconOf(FOLDER_FILE_TYPE).color});
        expect(icons.iconOfItem({path: "notes", kind: "other"})).toEqual(icons.iconOf(OTHER_FILE_TYPE));
    });

    test("each type keeps a short text for looks that cannot draw pictures", () => {
        const icons = iconsOn(new MemoryEditorStorage());
        expect(["a.ts", "a.blueprint.json", "a.png"].map(path => icons.textOf(icons.fileTypeOfPath(path)))).toEqual(["TS", "BLPR", "PNG"]);
        expect([icons.textOfItem({path: "art", kind: "folder"}), icons.textOf("unknown")]).toEqual(["DIR", "FILE"]);
        icons.add(".level.json");
        expect(icons.rows().find(row => row.fileType === ".level.json")?.text).toBe("LEVE");
    });

    test("a changed picture or colour is stored, read back by a fresh store, and reset one by one or all at once", () => {
        const storage = new MemoryEditorStorage();
        const icons = iconsOn(storage);
        const before = icons.version;
        icons.setPicture(".ts", "star");
        icons.setColor(FOLDER_FILE_TYPE, "#ABCDEF");
        expect(icons.version).toBeGreaterThan(before);
        expect([icons.iconOf(".ts").picture, icons.iconOf(FOLDER_FILE_TYPE).color]).toEqual(["star", "#abcdef"]);
        const reread = iconsOn(storage);
        expect([reread.iconOf(".ts").picture, reread.isChanged(".ts"), reread.isChanged(".js")]).toEqual(["star", true, false]);
        reread.reset(".ts");
        expect([reread.iconOf(".ts").picture, reread.isChanged(".ts")]).toEqual(["file-code", false]);
        reread.resetAll();
        expect(reread.rows().some(row => row.changed)).toBe(false);
        expect(iconsOn(storage).isChanged(FOLDER_FILE_TYPE)).toBe(false);
    });

    test("a project image becomes the picture with its path tidied; paths leaving the project and non-images are refused", () => {
        const storage = new MemoryEditorStorage();
        const icons = iconsOn(storage);
        icons.setPicture(SCENE_EXTENSION, " ./art\\hero.png ");
        expect(icons.iconOf(SCENE_EXTENSION).picture).toBe(HERO_IMAGE);
        expect(iconsOn(storage).iconOfPath("main.scene.json")).toEqual({picture: HERO_IMAGE, color: icons.rows().find(row => row.fileType === SCENE_EXTENSION)!.defaultIcon.color});
        for (const refused of ["../outside.png", "/abs/hero.png", "C:\\hero.png", "notes.txt", "no-such-icon", ""]) icons.setPicture(SCENE_EXTENSION, refused);
        expect(icons.iconOf(SCENE_EXTENSION).picture).toBe(HERO_IMAGE);
        expect([pictureOf("art/a/../../b.png"), pictureOf("Art/Photo.JPG"), pictureOf("folder")]).toEqual([undefined, "Art/Photo.JPG", "folder"]);
    });

    test("setting an icon back to its default clears the change; unknown pictures and bad colours are ignored", () => {
        const icons = iconsOn(new MemoryEditorStorage());
        icons.setColor(".md", RED);
        icons.setColor(".md", icons.rows().find(row => row.fileType === ".md")!.defaultIcon.color);
        expect(icons.isChanged(".md")).toBe(false);
        const picture = icons.iconOf(".md").picture;
        icons.setPicture(".md", "   ");
        icons.setColor(".md", "red");
        expect([icons.iconOf(".md").picture, icons.isChanged(".md")]).toEqual([picture, false]);
    });

    test("added suffixes need a dot, no path separators and no duplicate, then match, persist and can be removed", () => {
        const storage = new MemoryEditorStorage();
        const icons = iconsOn(storage);
        expect([icons.add(""), icons.add("txt"), icons.add("."), icons.add(".a/b"), icons.add(".a\\b"), icons.add(".TXT")].every(problem => problem !== undefined)).toBe(true);
        expect(icons.add(" .Level.Json ")).toBeUndefined();
        expect(icons.fileTypeOfPath("one.level.json")).toBe(".level.json");
        expect(icons.iconOfPath("one.level.json")).toEqual(icons.iconOf(OTHER_FILE_TYPE));
        icons.setColor(".level.json", BLUE);
        icons.setPicture(".level.json", "map");
        const reread = iconsOn(storage);
        expect(reread.rows().filter(row => row.origin === "added").map(row => [row.fileType, row.icon])).toEqual([[".level.json", {picture: "map", color: BLUE}]]);
        reread.remove(".level.json");
        expect([reread.has(".level.json"), reread.fileTypeOfPath("one.level.json")]).toEqual([false, ".json"]);
        reread.remove(".json");
        expect(reread.has(".json")).toBe(true);
    });

    test("stored entries from badge texts keep their colour and take the default picture; broken entries are dropped", () => {
        const storage = new MemoryEditorStorage();
        storage.write(FILE_TYPE_ICONS_STORAGE_KEY, "{not json");
        expect(iconsOn(storage).rows().some(row => row.changed)).toBe(false);
        storage.write(FILE_TYPE_ICONS_STORAGE_KEY, JSON.stringify({
            icons: {
                ".ts": {text: "T", background: RED},
                ".js": {text: 1, background: "blue"},
                ".css": {picture: "no-such-icon", color: BLUE},
                ".html": {picture: HERO_IMAGE, color: 7},
                ".md": "old",
                ".nope": {text: "N", background: RED},
                ".ok": {picture: "star", color: RED},
            },
            added: [".ok", "bad", 3],
        }));
        const icons = iconsOn(storage);
        expect(icons.rows().filter(row => row.changed).map(row => [row.fileType, row.icon])).toEqual([
            [".ts", {picture: "file-code", color: RED}],
            [".css", {picture: "paintbrush", color: BLUE}],
            [".html", {picture: HERO_IMAGE, color: icons.rows().find(row => row.fileType === ".html")!.defaultIcon.color}],
            [".ok", {picture: "star", color: RED}],
        ]);
        expect(icons.rows().filter(row => row.origin === "added").map(row => row.fileType)).toEqual([".ok"]);
    });

    test("swapping the storage reads the new one and moves the version on", () => {
        let storage = new MemoryEditorStorage();
        const icons = new FileTypeIcons(() => storage);
        const before = icons.version;
        const other = new MemoryEditorStorage();
        other.write(FILE_TYPE_ICONS_STORAGE_KEY, JSON.stringify({icons: {".ts": {picture: "star", color: RED}}, added: []}));
        storage = other;
        expect(icons.version).toBeGreaterThan(before);
        expect(icons.iconOf(".ts")).toEqual({picture: "star", color: RED});
    });
});
