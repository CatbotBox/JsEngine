import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {PLAIN_CLICK} from "../../engine/ui/selection/listSelection";
import {acceptsFolderDrop, assetDragPayload, movedPathsFor} from "./projectDrops";
import {projectFileKind} from "./projectFiles";
import {projectKeyAction} from "./projectKeys";
import {PROJECT_ITEM_BADGES, projectCrumbs} from "./projectListing";
import {ProjectPanel} from "./projectPanel";
import {BLUEPRINTS_OPEN_IN_APP_EDITOR_TEXT} from "./projectOpening";
import {projectPanelFixture} from "./projectPanelTestHarness";
import type {ProjectPanelFixture} from "./projectPanelTestHarness";

const FILES = {
    "scenes/main.scene.json": "{}",
    "scenes/level 10.scene.json": "{}",
    "scenes/level 2.scene.json": "{}",
    "art/hero.png": "png",
    "art/sprites/coin.pattern.json": "{}",
    "art/sprites/coin.png": "png",
    "README.md": "readme",
};
const EMPTY_FOLDERS = ["audio"];
const ENTITY = 4 as Entity;
const EXTEND: typeof PLAIN_CLICK = {toggle: false, extend: true};
const DELETE_CONFIRMED = true;
const BLUEPRINT_PATH = "blueprints/mover.blueprint.json";
const SCRIPT_PATH = "scripts/mover.ts";
const IMAGE_PATH = "art/hero.png";
const NO_REBUILDS = false;

const fixtures: ProjectPanelFixture[] = [];

afterEach(() => {
    for (const fixture of fixtures.splice(0)) {
        fixture.panel.dispose();
        fixture.workspace.stop();
    }
});

async function opened(): Promise<ProjectPanelFixture> {
    const fixture = await projectPanelFixture(FILES, EMPTY_FOLDERS);
    fixtures.push(fixture);
    return fixture;
}

function shown(fixture: ProjectPanelFixture): string[] {
    return fixture.panel.shownItems().map(item => `${PROJECT_ITEM_BADGES[item.kind]} ${item.path}`);
}

describe("ProjectPanel listing", () => {
    test("a folder lists its folders, then its files, each by name with numbers in order", async () => {
        const fixture = await opened();
        expect(shown(fixture)).toEqual(["DIR art", "DIR audio", "DIR scenes", "FILE README.md"]);
        fixture.panel.openFolder("scenes");
        expect(shown(fixture)).toEqual(["SCN scenes/level 2.scene.json", "SCN scenes/level 10.scene.json", "SCN scenes/main.scene.json"]);
        expect(projectCrumbs(fixture.files.rootLabel, fixture.panel.currentFolder)).toEqual([{label: "fixture", folder: ""}, {label: "scenes", folder: "scenes"}]);
    });

    test("a search lists matches from every folder, and a t: filter keeps one kind; clearing it shows the folder again", async () => {
        const fixture = await opened();
        fixture.panel.openFolder("scenes");
        fixture.panel.setSearch("coin");
        expect([fixture.panel.searching, shown(fixture)]).toEqual([true, ["PAT art/sprites/coin.pattern.json", "IMG art/sprites/coin.png"]]);
        fixture.panel.setSearch("t:image");
        expect(shown(fixture)).toEqual(["IMG art/sprites/coin.png", "IMG art/hero.png"]);
        fixture.panel.setSearch("");
        expect(shown(fixture)[0]).toBe("SCN scenes/level 2.scene.json");
    });

    test("revealing a file opens its folder, expands its parents and selects it without inspecting it", async () => {
        const fixture = await opened();
        const revealed: string[] = [];
        fixture.panel.on("reveal", () => revealed.push(fixture.panel.primaryPath ?? ""));
        fixture.workspace.reveal("art/sprites/coin.png");
        expect([fixture.panel.currentFolder, fixture.panel.isExpanded("art"), fixture.panel.selectedPaths, revealed]).toEqual(["art/sprites", true, ["art/sprites/coin.png"], ["art/sprites/coin.png"]]);
        expect(fixture.workspace.inspectedFile).toBeUndefined();
    });

    test("clicks select like a list, Shift extends over the shown items, and a selected file is inspected", async () => {
        const fixture = await opened();
        fixture.panel.clickItem("art", PLAIN_CLICK);
        fixture.panel.clickItem("README.md", EXTEND);
        expect(fixture.panel.selectedPaths).toEqual(["art", "audio", "scenes", "README.md"]);
        expect(fixture.workspace.inspectedFile?.path).toBe("README.md");
    });

    test("without a blueprint editor in the host, activating a blueprint says it opens in the engine-drawn editor, a script opens externally and an image opens nothing", async () => {
        const fixture = await opened();
        const openedExternally: string[] = [];
        Object.assign(fixture.files, {openExternally: async (path: string) => void openedExternally.push(path)});
        fixture.panel.activate(BLUEPRINT_PATH, projectFileKind(BLUEPRINT_PATH));
        const blueprintStatus = fixture.workspace.status;
        for (const path of [SCRIPT_PATH, IMAGE_PATH]) fixture.panel.activate(path, projectFileKind(path));
        expect([openedExternally, blueprintStatus]).toEqual([[SCRIPT_PATH], {level: "info", text: BLUEPRINTS_OPEN_IN_APP_EDITOR_TEXT}]);
    });

    test("with a blueprint editor in the host, activating a blueprint opens it there while a script still opens externally", async () => {
        const fixture = await opened();
        const openedExternally: string[] = [], openedBlueprints: string[] = [];
        Object.assign(fixture.files, {openExternally: async (path: string) => void openedExternally.push(path)});
        const panel = new ProjectPanel(fixture.workspace, {prompts: fixture.prompts, rebuildsOnCodeChange: NO_REBUILDS, openBlueprint: path => openedBlueprints.push(path)});
        for (const path of [BLUEPRINT_PATH, SCRIPT_PATH]) panel.activate(path, projectFileKind(path));
        await Promise.resolve();
        panel.dispose();
        expect([openedBlueprints, openedExternally]).toEqual([[BLUEPRINT_PATH], [SCRIPT_PATH]]);
    });
});

describe("ProjectPanel file operations, each one undo step", () => {
    test("New Folder creates the named folder in the given folder; undo removes it", async () => {
        const fixture = await opened();
        fixture.prompts.textAnswer = "levels";
        await fixture.panel.createFolder("scenes");
        expect([fixture.files.directories.has("scenes/levels"), fixture.workspace.undo.undoLabel, shown(fixture).includes("DIR scenes")]).toEqual([true, "Create Folder", true]);
        await fixture.workspace.undoLast();
        expect(fixture.files.directories.has("scenes/levels")).toBe(false);
    });

    test("New Scene writes an empty scene, reveals it, and refuses a name already taken", async () => {
        const fixture = await opened();
        fixture.prompts.textAnswer = "boss";
        await fixture.panel.createScene("scenes");
        expect([fixture.files.text("scenes/boss.scene.json")?.includes("\"entities\": []"), fixture.panel.selectedPaths]).toEqual([true, ["scenes/boss.scene.json"]]);
        expect(fixture.panel.nameProblem("scenes", "main.scene.json")).toBe("main.scene.json already exists here");
    });

    test("Rename moves the file, the selection and the Inspector follow it, and undo moves it back", async () => {
        const fixture = await opened();
        fixture.panel.openFolder("art");
        fixture.panel.clickItem("art/hero.png", PLAIN_CLICK);
        fixture.prompts.textAnswer = "player.png";
        await fixture.panel.rename("art/hero.png");
        expect([fixture.files.files.has("art/player.png"), fixture.panel.selectedPaths, fixture.workspace.inspectedFile?.path, fixture.workspace.undo.undoLabel]).toEqual([true, ["art/player.png"], "art/player.png", "Rename"]);
        await fixture.workspace.undoLast();
        expect([fixture.files.files.has("art/hero.png"), fixture.files.files.has("art/player.png")]).toEqual([true, false]);
    });

    test("Delete asks first and does nothing unconfirmed; confirmed, undo restores the whole folder", async () => {
        const fixture = await opened();
        await fixture.panel.remove(["art"]);
        expect([fixture.prompts.askedTitles, fixture.files.files.has("art/hero.png")]).toEqual([["Delete"], true]);
        fixture.prompts.choiceAnswer = DELETE_CONFIRMED;
        await fixture.panel.remove(["art"]);
        expect([fixture.files.files.has("art/sprites/coin.png"), fixture.workspace.undo.undoLabel]).toEqual([false, "Delete art"]);
        await fixture.workspace.undoLast();
        expect([fixture.files.text("art/sprites/coin.png"), fixture.files.text("art/hero.png")]).toEqual(["png", "png"]);
    });

    test("Duplicate copies beside the original with a number and selects the copies; Move Into a folder moves the topmost paths", async () => {
        const fixture = await opened();
        await fixture.panel.duplicate(["art/hero.png", "art"]);
        expect([fixture.files.files.has("art 1/hero.png"), fixture.panel.selectedPaths, fixture.workspace.undo.undoLabel]).toEqual([true, ["art 1"], "Duplicate"]);
        await fixture.panel.moveInto(["art/hero.png", "README.md"], "scenes");
        expect([fixture.files.files.has("scenes/hero.png"), fixture.files.files.has("scenes/README.md"), fixture.workspace.undo.undoLabel]).toEqual([true, true, "Move 2 items"]);
        await fixture.workspace.undoLast();
        expect([fixture.files.files.has("art/hero.png"), fixture.files.files.has("README.md")]).toEqual([true, true]);
    });

    test("deleting the shown folder shows its parent", async () => {
        const fixture = await opened();
        fixture.panel.openFolder("art/sprites");
        fixture.prompts.choiceAnswer = DELETE_CONFIRMED;
        await fixture.panel.remove(["art"]);
        expect(fixture.panel.currentFolder).toBe("");
    });
});

describe("the settings file of an image or a sound", () => {
    const IMAGE_SETTINGS = "hero settings", SOUND_SETTINGS = "jump settings";
    const WITH_SETTINGS = {
        "art/hero.png": "png",
        "art/hero.png.sprite.json": IMAGE_SETTINGS,
        "art/jump.wav": "wav",
        "art/jump.wav.clip.json": SOUND_SETTINGS,
        "old/readme.md": "readme",
    };
    const paths = (fixture: ProjectPanelFixture): string[] => [...fixture.files.files.keys()].sort();

    async function openedWith(texts: Readonly<Record<string, string>> = {}): Promise<ProjectPanelFixture> {
        const fixture = await projectPanelFixture({...WITH_SETTINGS, ...texts});
        fixtures.push(fixture);
        return fixture;
    }

    test("is renamed and moved with its asset in one undo step, also when both are chosen", async () => {
        const fixture = await openedWith(), before = paths(fixture);
        fixture.prompts.textAnswer = "player.png";
        await fixture.panel.rename("art/hero.png");
        expect([fixture.files.text("art/player.png.sprite.json"), fixture.files.files.has("art/hero.png.sprite.json"), fixture.panel.nameProblem("art", "player.png")]).toEqual([IMAGE_SETTINGS, false, "player.png already exists here"]);
        await fixture.workspace.undoLast();
        expect(paths(fixture)).toEqual(before);
        await fixture.panel.moveInto(["art/jump.wav", "art/jump.wav.clip.json"], "old");
        expect([fixture.files.text("old/jump.wav"), fixture.files.text("old/jump.wav.clip.json"), fixture.workspace.undo.undoLabel]).toEqual(["wav", SOUND_SETTINGS, "Move"]);
        await fixture.workspace.undoLast();
        expect(paths(fixture)).toEqual(before);
        await fixture.workspace.redoLast();
        expect(fixture.files.text("old/jump.wav.clip.json")).toBe(SOUND_SETTINGS);
    });

    test("is copied and deleted with its asset; the copy alone is selected", async () => {
        const fixture = await openedWith(), before = paths(fixture);
        await fixture.panel.duplicate(["art/hero.png"]);
        expect([fixture.files.text("art/hero 1.png.sprite.json"), fixture.panel.selectedPaths, fixture.workspace.undo.undoLabel]).toEqual([IMAGE_SETTINGS, ["art/hero 1.png"], "Duplicate"]);
        await fixture.workspace.undoLast();
        expect(paths(fixture)).toEqual(before);
        fixture.prompts.choiceAnswer = DELETE_CONFIRMED;
        await fixture.panel.remove(["art/jump.wav"]);
        expect([paths(fixture).filter(path => path.includes("jump")), fixture.workspace.undo.undoLabel]).toEqual([[], "Delete jump.wav"]);
        await fixture.workspace.undoLast();
        expect(paths(fixture)).toEqual(before);
    });

    test("that is left over from another asset is never replaced or taken over", async () => {
        const leftOver = "left over";
        const fixture = await openedWith({"old/hero.png.sprite.json": leftOver, "art/hero 1.png.sprite.json": leftOver});
        await fixture.panel.moveInto(["art/hero.png"], "old");
        expect([fixture.files.files.has("old/hero.png"), fixture.files.text("old/hero.png.sprite.json"), fixture.files.text("art/hero.png.sprite.json")]).toEqual([false, leftOver, IMAGE_SETTINGS]);
        await fixture.panel.duplicate(["art/hero.png"]);
        expect([fixture.panel.selectedPaths, fixture.files.text("art/hero 1.png.sprite.json"), fixture.files.text("art/hero 2.png.sprite.json")]).toEqual([["art/hero 2.png"], leftOver, IMAGE_SETTINGS]);
        await fixture.panel.rename("art/hero.png");
        const renameProblem = fixture.prompts.askedTexts[0].validate;
        expect(["hero 1.png", "player.png"].map(name => renameProblem?.(name))).toEqual(["hero 1.png.sprite.json already exists here", undefined]);
    });
});

describe("project drag payloads and keys", () => {
    test("a dragged item moves the selection when it is selected, else alone", () => {
        expect([movedPathsFor(["art", "art/hero.png", "README.md"], "README.md"), movedPathsFor(["art"], "README.md")]).toEqual([["art", "README.md"], ["README.md"]]);
        expect(assetDragPayload(["art/hero.png"], "art/hero.png", "image")).toEqual({kind: "asset", path: "art/hero.png", fileKind: "image", movedPaths: ["art/hero.png"]});
    });

    test("a folder takes dragged files from elsewhere and entities (as prefabs), never a folder into itself or its own parent", () => {
        const drag = assetDragPayload([], "art/hero.png", "image");
        expect([acceptsFolderDrop(drag, "scenes"), acceptsFolderDrop(drag, "art"), acceptsFolderDrop(assetDragPayload(["art"], "art", "other"), "art/sprites")]).toEqual([true, false, false]);
        expect([acceptsFolderDrop({kind: "entities", entities: [ENTITY]}, "art"), acceptsFolderDrop({kind: "entities", entities: []}, "art")]).toEqual([true, false]);
    });

    test("Delete, F2, Enter, Ctrl+D and Ctrl+A map to the panel's key actions, by DOM or engine key name", () => {
        const plain = false, command = true;
        expect([projectKeyAction("delete", plain), projectKeyAction("f2", plain), projectKeyAction("return", plain)]).toEqual(["remove", "rename", "activate"]);
        expect([projectKeyAction("Delete", plain), projectKeyAction("Delete", command), projectKeyAction("F2", plain), projectKeyAction("Enter", plain), projectKeyAction("D", command), projectKeyAction("a", command), projectKeyAction("a", plain)])
            .toEqual(["remove", undefined, "rename", "activate", "duplicate", "selectAll", undefined]);
    });
});

describe("ProjectPanel hides the project's generated folder", () => {
    const WITH_GENERATED = {
        "generated/systems.ts": "export {}",
        "generated/schemas/coin.ts": "export {}",
        "tools/generated/coin notes.md": "notes",
        "art/coin.png": "png",
    };

    async function withGenerated(): Promise<ProjectPanelFixture> {
        const fixture = await projectPanelFixture(WITH_GENERATED);
        fixtures.push(fixture);
        return fixture;
    }

    test("the root generated folder is left out of the folder tree, the listing and search, but a nested one stays", async () => {
        const fixture = await withGenerated();
        expect(fixture.panel.root.folders.map(folder => folder.path)).toEqual(["art", "tools"]);
        expect(shown(fixture)).toEqual(["DIR art", "DIR tools"]);
        fixture.panel.openFolder("tools");
        expect(shown(fixture)).toEqual(["DIR tools/generated"]);
        fixture.panel.setSearch("coin");
        expect(fixture.panel.shownItems().map(item => item.path).sort()).toEqual(["art/coin.png", "tools/generated/coin notes.md"]);
    });

    test("the panel's entries keep the generated files for everything else that reads them", async () => {
        const fixture = await withGenerated();
        const listed = (await fixture.files.list()).map(entry => entry.path).sort();
        expect(fixture.panel.entries.map(entry => entry.path).sort()).toEqual(listed);
        expect(fixture.panel.entries.some(entry => entry.path === "generated/systems.ts")).toBe(true);
        expect(fixture.panel.existingPaths().has("generated")).toBe(true);
    });

    test("revealing or opening a generated path changes nothing instead of failing", async () => {
        const fixture = await withGenerated();
        fixture.panel.openFolder("art");
        fixture.panel.clickItem("art/coin.png", PLAIN_CLICK);
        const revealed: string[] = [];
        fixture.panel.on("reveal", () => revealed.push(fixture.panel.primaryPath ?? ""));
        fixture.workspace.reveal("generated/systems.ts");
        fixture.panel.openFolder("generated/schemas");
        expect([fixture.panel.currentFolder, fixture.panel.selectedPaths, revealed]).toEqual(["art", ["art/coin.png"], []]);
    });
});
