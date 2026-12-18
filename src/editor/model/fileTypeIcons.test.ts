import {describe, expect, test} from "../../engine/testing/harness";
import {BLUEPRINT_FILE_SUFFIX} from "../../engine/project/projectManifest";
import {builtInFileTypes, FILE_TYPE_ICONS_STORAGE_KEY, FileTypeIcons, FOLDER_FILE_TYPE, OTHER_FILE_TYPE} from "./fileTypeIcons";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {PROJECT_FILE_KIND_TITLES, SCENE_EXTENSION} from "./projectFiles";
import type {ProjectFileKind} from "./projectFiles";

const RED = "#ff0000";
const BLUE = "#0000ff";

function iconsOn(storage: MemoryEditorStorage): FileTypeIcons {
    return new FileTypeIcons(() => storage);
}

describe("file type icons", () => {
    test("the defaults give each listed suffix its own icon, and every project file kind has at least one", () => {
        const icons = iconsOn(new MemoryEditorStorage());
        const shown = builtInFileTypes().map(fileType => JSON.stringify(icons.iconOf(fileType)));
        expect(new Set(shown).size).toBe(shown.length);
        const paths: Readonly<Record<ProjectFileKind, string>> = {
            scene: "a.scene.json", prefab: "a.prefab.json", dataAsset: "a.asset.json", mesh: "a.obj", image: "a.png", pattern: "a.pattern.json",
            spriteAnimation: "a.spriteanim.json", textAnimation: "a.textanim.json", audio: "a.wav", curve: "a.curve.json", blueprint: "a.blueprint.json", code: "a.ts", other: "a.bin",
        };
        const kinds = Object.keys(PROJECT_FILE_KIND_TITLES) as ProjectFileKind[];
        expect(new Set(kinds.map(kind => icons.iconOfPath(paths[kind]).text)).size).toBe(kinds.length);
        expect(["a.ts", "a.js", "a.json", "a.md", "a.txt", "a.wgsl", "a.css", "a.html"].map(path => icons.iconOfPath(path).text)).toEqual(["TS", "JS", "JSON", "MD", "TXT", "WGSL", "CSS", "HTML"]);
    });

    test("a path takes the longest matching suffix in any case; folders and unknown files take their own icons", () => {
        const icons = iconsOn(new MemoryEditorStorage());
        expect(icons.fileTypeOfPath("art/Hero.Blueprint.JSON")).toBe(BLUEPRINT_FILE_SUFFIX);
        expect(icons.iconOfPath("x.blueprint.json").text).toBe("BLPR");
        expect(icons.fileTypeOfPath("scenes/main.scene.json")).toBe(SCENE_EXTENSION);
        expect(icons.fileTypeOfPath("settings.json")).toBe(".json");
        expect(icons.fileTypeOfPath("data.bin")).toBe(OTHER_FILE_TYPE);
        expect(icons.iconOfItem({path: "art", kind: "folder"})).toEqual(icons.iconOf(FOLDER_FILE_TYPE));
        expect(icons.iconOfItem({path: "notes", kind: "other"})).toEqual(icons.iconOf(OTHER_FILE_TYPE));
    });

    test("changed icons are stored, read back by a fresh store, and reset one by one or all at once", () => {
        const storage = new MemoryEditorStorage();
        const icons = iconsOn(storage);
        const before = icons.version;
        icons.setText(".ts", "  TYPESCRIPT ");
        icons.setBackground(FOLDER_FILE_TYPE, "#ABCDEF");
        expect(icons.version).toBeGreaterThan(before);
        expect([icons.iconOf(".ts").text, icons.iconOf(FOLDER_FILE_TYPE).background]).toEqual(["TYPE", "#abcdef"]);
        const reread = iconsOn(storage);
        expect([reread.iconOf(".ts").text, reread.isChanged(".ts"), reread.isChanged(".js")]).toEqual(["TYPE", true, false]);
        reread.reset(".ts");
        expect([reread.iconOf(".ts").text, reread.isChanged(".ts")]).toEqual(["TS", false]);
        reread.resetAll();
        expect(reread.rows().some(row => row.changed)).toBe(false);
        expect(iconsOn(storage).isChanged(FOLDER_FILE_TYPE)).toBe(false);
    });

    test("setting an icon back to its default clears the change; empty text and bad colours are ignored", () => {
        const icons = iconsOn(new MemoryEditorStorage());
        icons.setBackground(".md", RED);
        icons.setBackground(".md", icons.rows().find(row => row.fileType === ".md")!.defaultIcon.background);
        expect(icons.isChanged(".md")).toBe(false);
        const text = icons.iconOf(".md").text;
        icons.setText(".md", "   ");
        icons.setBackground(".md", "red");
        expect([icons.iconOf(".md").text, icons.isChanged(".md")]).toEqual([text, false]);
    });

    test("added suffixes need a dot, no path separators and no duplicate, then match, persist and can be removed", () => {
        const storage = new MemoryEditorStorage();
        const icons = iconsOn(storage);
        expect([icons.add(""), icons.add("txt"), icons.add("."), icons.add(".a/b"), icons.add(".a\\b"), icons.add(".TXT")].every(problem => problem !== undefined)).toBe(true);
        expect(icons.add(" .Level.Json ")).toBeUndefined();
        expect(icons.fileTypeOfPath("one.level.json")).toBe(".level.json");
        expect(icons.iconOfPath("one.level.json").text).toBe("LEVE");
        icons.setBackground(".level.json", BLUE);
        const reread = iconsOn(storage);
        expect(reread.rows().filter(row => row.origin === "added").map(row => [row.fileType, row.icon.background])).toEqual([[".level.json", BLUE]]);
        reread.remove(".level.json");
        expect([reread.has(".level.json"), reread.fileTypeOfPath("one.level.json")]).toEqual([false, ".json"]);
        reread.remove(".json");
        expect(reread.has(".json")).toBe(true);
    });

    test("stored text that is not JSON or not the right shape is ignored, keeping whatever entries are valid", () => {
        const storage = new MemoryEditorStorage();
        storage.write(FILE_TYPE_ICONS_STORAGE_KEY, "{not json");
        expect(iconsOn(storage).rows().some(row => row.changed)).toBe(false);
        storage.write(FILE_TYPE_ICONS_STORAGE_KEY, JSON.stringify({
            icons: {".ts": {text: "T", background: RED}, ".js": {text: 1, background: RED}, ".css": {text: "C", background: "blue"}, ".nope": {text: "N", background: RED}},
            added: [".ok", "bad", 3],
        }));
        const icons = iconsOn(storage);
        expect(icons.rows().filter(row => row.changed).map(row => row.fileType)).toEqual([".ts"]);
        expect(icons.rows().filter(row => row.origin === "added").map(row => row.fileType)).toEqual([".ok"]);
    });

    test("swapping the storage reads the new one and moves the version on", () => {
        let storage = new MemoryEditorStorage();
        const icons = new FileTypeIcons(() => storage);
        const before = icons.version;
        const other = new MemoryEditorStorage();
        other.write(FILE_TYPE_ICONS_STORAGE_KEY, JSON.stringify({icons: {".ts": {text: "X", background: RED}}, added: []}));
        storage = other;
        expect(icons.version).toBeGreaterThan(before);
        expect(icons.iconOf(".ts").text).toBe("X");
    });
});
