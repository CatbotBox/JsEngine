import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {PLAIN_CLICK} from "../../engine/ui/selection/listSelection";
import {CODE_STAYS_TEXT, UPDATES_WHILE_STOPPED_TEXT} from "./fileMoveQuestion";
import {STARTED_MEANWHILE_TEXT} from "./projectFileEdits";
import {acceptsFolderDrop, assetDragPayload, movedPathsFor} from "./projectDrops";
import {projectFileKind} from "./projectFiles";
import {EXTERNAL_EDITOR_FAILED_TITLE} from "./projectOpening";
import {projectKeyAction} from "./projectKeys";
import {projectCrumbs} from "./projectListing";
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
const README_PATH = "README.md";
const IMAGE_PATH = "art/hero.png";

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
    return fixture.panel.shownItems().map(item => `${item.kind} ${item.path}`);
}

describe("ProjectPanel listing", () => {
    test("a folder lists its folders, then its files, each by name with numbers in order", async () => {
        const fixture = await opened();
        expect(shown(fixture)).toEqual(["folder art", "folder audio", "folder scenes", "other README.md"]);
        fixture.panel.openFolder("scenes");
        expect(shown(fixture)).toEqual(["scene scenes/level 2.scene.json", "scene scenes/level 10.scene.json", "scene scenes/main.scene.json"]);
        expect(projectCrumbs(fixture.files.rootLabel, fixture.panel.currentFolder)).toEqual(["fixture", "scenes"]);
    });

    test("a search lists matches from every folder, and a t: filter keeps one kind; clearing it shows the folder again", async () => {
        const fixture = await opened();
        fixture.panel.openFolder("scenes");
        fixture.panel.setSearch("coin");
        expect([fixture.panel.searching, shown(fixture)]).toEqual([true, ["pattern art/sprites/coin.pattern.json", "image art/sprites/coin.png"]]);
        fixture.panel.setSearch("t:image");
        expect(shown(fixture)).toEqual(["image art/sprites/coin.png", "image art/hero.png"]);
        fixture.panel.setSearch("");
        expect(shown(fixture)[0]).toBe("scene scenes/level 2.scene.json");
    });

    test("revealing a file opens its folder and selects it without inspecting it", async () => {
        const fixture = await opened();
        const revealed: string[] = [];
        fixture.panel.on("reveal", () => revealed.push(fixture.panel.primaryPath ?? ""));
        fixture.workspace.reveal("art/sprites/coin.png");
        expect([fixture.panel.currentFolder, fixture.panel.selectedPaths, revealed]).toEqual(["art/sprites", ["art/sprites/coin.png"], ["art/sprites/coin.png"]]);
        expect(fixture.workspace.inspectedFile).toBeUndefined();
    });

    test("clicks select like a list, Shift extends over the shown items, and a selected file is inspected", async () => {
        const fixture = await opened();
        fixture.panel.clickItem("art", PLAIN_CLICK);
        fixture.panel.clickItem("README.md", EXTEND);
        expect(fixture.panel.selectedPaths).toEqual(["art", "audio", "scenes", "README.md"]);
        expect(fixture.workspace.inspectedFile?.path).toBe("README.md");
    });

    test("activating a blueprint opens it in the Blueprint panel, scripts and other texts in the Code panel where no external editor can open, and an image nothing", async () => {
        const fixture = await opened();
        for (const path of [BLUEPRINT_PATH, SCRIPT_PATH, README_PATH, IMAGE_PATH]) fixture.panel.activate(path, projectFileKind(path));
        expect([fixture.openedBlueprints, fixture.openedCode]).toEqual([[BLUEPRINT_PATH], [SCRIPT_PATH, README_PATH]]);
    });

    test("where an external editor can open, scripts and other texts open in it, and the Code panel opens them when asked", async () => {
        const fixture = await opened(), openedExternally: string[] = [];
        Object.assign(fixture.files, {openExternally: async (path: string) => void openedExternally.push(path)});
        for (const path of [BLUEPRINT_PATH, SCRIPT_PATH, README_PATH, IMAGE_PATH]) fixture.panel.activate(path, projectFileKind(path));
        fixture.panel.openInCodePanel(SCRIPT_PATH);
        expect([fixture.openedBlueprints, openedExternally, fixture.openedCode]).toEqual([[BLUEPRINT_PATH], [SCRIPT_PATH, README_PATH], [SCRIPT_PATH]]);
    });

    test("only files that every computer shows as text open outside, others that it might run open in the Code panel", async () => {
        const fixture = await opened(), openedExternally: string[] = [];
        Object.assign(fixture.files, {openExternally: async (path: string) => void openedExternally.push(path)});
        const mightRun = ["tools/setup.bat", "tools/Setup.COMMAND", "tools/build.js", "tools/play.py", "tools/page.html", "tools/run"], texts = ["tools/notes.txt", "scripts/coin.TS"];
        for (const path of [...mightRun, ...texts]) fixture.panel.activate(path, projectFileKind(path));
        expect([fixture.openedCode, openedExternally]).toEqual([mightRun, texts]);
    });

    test("an external editor that does not open is told, and the Code panel is offered instead", async () => {
        const fixture = await opened();
        Object.assign(fixture.files, {openExternally: async () => { throw new Error("no such program"); }});
        await fixture.panel.openExternally(SCRIPT_PATH);
        expect([fixture.prompts.askedTitles, fixture.prompts.askedChoices[0].message, fixture.openedCode]).toEqual([[EXTERNAL_EDITOR_FAILED_TITLE], "no such program", []]);
        fixture.prompts.choiceAnswer = true;
        await fixture.panel.openExternally(SCRIPT_PATH);
        expect(fixture.openedCode).toEqual([SCRIPT_PATH]);
    });
});

describe("ProjectPanel file operations, each one undo step", () => {
    test("New Folder creates the named folder in the given folder; undo removes it", async () => {
        const fixture = await opened();
        fixture.prompts.textAnswer = "levels";
        await fixture.panel.createFolder("scenes");
        expect([fixture.files.directories.has("scenes/levels"), fixture.workspace.undo.undoLabel, shown(fixture).includes("folder scenes")]).toEqual([true, "Create Folder", true]);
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

    test("Delete says which files and lines of code use what is deleted, in a list, leaving out what is deleted with it", async () => {
        const fixture = await opened(), {files, prompts, panel} = fixture;
        files.put("scenes/main.scene.json", JSON.stringify({sprite: IMAGE_PATH, again: IMAGE_PATH}));
        files.put("scenes/level 2.scene.json", JSON.stringify({sprite: "art/sprites/coin.png"}));
        files.put("art/hero.prefab.json", JSON.stringify({sprite: IMAGE_PATH}));
        files.put(SCRIPT_PATH, `\nconst HERO = "${IMAGE_PATH}";`);
        await panel.reload();
        await panel.remove([IMAGE_PATH]);
        await panel.remove(["art"]);
        await panel.remove(["README.md"]);
        await panel.remove(["art", "scenes", SCRIPT_PATH]);
        expect(prompts.askedChoices.map(({list}) => list)).toEqual([
            {heading: "Used by 2 files and 1 line of code:", lines: ["scenes/main.scene.json", "art/hero.prefab.json", `${SCRIPT_PATH}:2`]},
            {heading: "Used by 2 files and 1 line of code:", lines: ["scenes/main.scene.json", "scenes/level 2.scene.json", `${SCRIPT_PATH}:2`]},
            undefined,
            undefined,
        ]);
        expect(files.files.has(IMAGE_PATH)).toBe(true);
    });

    test("nothing is asked or deleted when what uses it cannot be found out", async () => {
        const fixture = await opened();
        fixture.prompts.choiceAnswer = DELETE_CONFIRMED;
        fixture.files.usesOf = () => Promise.reject(new Error("the project server does not answer"));
        await fixture.panel.remove(["art"]);
        expect([fixture.prompts.askedTitles, fixture.files.files.has(IMAGE_PATH), fixture.workspace.status]).toEqual([[], true, {level: "error", text: "the project server does not answer"}]);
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

    test("a folder that is or holds another project is not duplicated and says why; what is selected with it is", async () => {
        const fixture = await opened();
        await fixture.files.makeDirectory("art/sprites/inner");
        fixture.files.otherProjects.add("art/sprites/inner");
        await fixture.panel.reload();
        await fixture.panel.duplicate(["art", "README.md"]);
        await fixture.panel.duplicate(["art/sprites/inner"]);
        expect([fixture.panel.selectedPaths, [...fixture.files.directories].filter(path => path.includes(" 1"))]).toEqual([["README 1.md"], []]);
        expect(fixture.workspace.status).toEqual({level: "warn", text: "art/sprites/inner is not duplicated: art/sprites/inner is another project"});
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

describe("renaming and moving what other files use", () => {
    const COIN = "art/sprites/coin.png", NEW_IMAGE = "art/player.png", USER = "data/skins.asset.json", BOTH_USER = "data/both.asset.json";
    const USED = {[USER]: `{"skin":  "${IMAGE_PATH}"}`, [BOTH_USER]: `["${IMAGE_PATH}", "${COIN}"]`};
    const UPDATE = "update", ONLY = "moveOnly";

    async function openedUsed(texts: Readonly<Record<string, string>> = USED): Promise<ProjectPanelFixture> {
        const fixture = await projectPanelFixture({...FILES, ...texts}, EMPTY_FOLDERS);
        fixtures.push(fixture);
        fixture.prompts.textAnswer = "player.png";
        return fixture;
    }

    function asked({prompts}: ProjectPanelFixture): unknown[] {
        return prompts.askedChoices.map(({title, message, list, choices}) => [title, message, list, choices.map(({label, primary}) => primary === true ? `[${label}]` : label)]);
    }

    function textsOf({files}: ProjectPanelFixture, ...paths: readonly string[]): (string | undefined)[] {
        return paths.map(path => files.text(path));
    }

    test("Rename lists what uses the file and updates it as one undo step; Cancel changes nothing", async () => {
        const fixture = await openedUsed(), {files, panel, prompts, workspace} = fixture;
        await panel.rename(IMAGE_PATH);
        expect(asked(fixture)).toEqual([["Rename", `Rename ${IMAGE_PATH} to player.png?`, {heading: "Used by 2 files:", lines: [USER, BOTH_USER]}, ["[Rename and Update]", "Rename Only"]]]);
        expect([files.log, files.files.has(IMAGE_PATH), workspace.undo.canUndo]).toEqual([[], true, false]);

        prompts.choiceAnswer = UPDATE;
        await panel.rename(IMAGE_PATH);
        expect(textsOf(fixture, USER, BOTH_USER)).toEqual([`{"skin":  "${NEW_IMAGE}"}`, `["${NEW_IMAGE}", "${COIN}"]`]);
        expect([workspace.undo.depth, workspace.undo.undoLabel, workspace.status]).toEqual([1, "Rename", {level: "info", text: `Updated 2 files that used ${IMAGE_PATH}`}]);
        await workspace.undoLast();
        expect(textsOf(fixture, USER, BOTH_USER, IMAGE_PATH, NEW_IMAGE)).toEqual([USED[USER], USED[BOTH_USER], "png", undefined]);
        await workspace.redoLast();
        expect(textsOf(fixture, USER, IMAGE_PATH)).toEqual([`{"skin":  "${NEW_IMAGE}"}`, undefined]);
    });

    test("Rename Only leaves the files that use it, also when it is undone", async () => {
        const fixture = await openedUsed(), {files, panel, prompts, workspace} = fixture;
        prompts.choiceAnswer = ONLY;
        await panel.rename(IMAGE_PATH);
        expect(textsOf(fixture, USER, NEW_IMAGE)).toEqual([USED[USER], "png"]);
        files.put("data/new.asset.json", `"${NEW_IMAGE}"`);
        await workspace.undoLast();
        expect(textsOf(fixture, USER, IMAGE_PATH, "data/new.asset.json")).toEqual([USED[USER], "png", `"${NEW_IMAGE}"`]);
    });

    test("nothing is asked about a file nothing uses, and undo takes along what began to use it since", async () => {
        const fixture = await openedUsed({}), {files, panel, prompts, workspace} = fixture;
        await panel.rename(IMAGE_PATH);
        expect([prompts.askedChoices.length, files.files.has(NEW_IMAGE)]).toEqual([0, true]);
        files.put(USER, `"${NEW_IMAGE}"`);
        await workspace.undoLast();
        expect(textsOf(fixture, USER, IMAGE_PATH)).toEqual([`"${IMAGE_PATH}"`, "png"]);
    });

    test("lines of code are shown and said again afterwards, and never rewritten", async () => {
        const code = `const HERO = "${IMAGE_PATH}";`, fixture = await openedUsed({[SCRIPT_PATH]: code}), {panel, prompts, workspace} = fixture;
        prompts.choiceAnswer = ONLY;
        await panel.rename(IMAGE_PATH);
        expect(asked(fixture)).toEqual([["Rename", `Rename ${IMAGE_PATH} to player.png? ${CODE_STAYS_TEXT}`, {heading: "Used by 1 line of code:", lines: [`${SCRIPT_PATH}:1`]}, ["[Rename]"]]]);
        expect([...textsOf(fixture, SCRIPT_PATH, NEW_IMAGE), workspace.status]).toEqual([code, "png", {level: "warn", text: `Still named in the code: ${IMAGE_PATH}, in ${SCRIPT_PATH}:1`}]);
        fixture.files.put(USER, `"${NEW_IMAGE}"`);
        await workspace.undoLast();
        expect(textsOf(fixture, USER, SCRIPT_PATH, IMAGE_PATH)).toEqual([`"${IMAGE_PATH}"`, code, "png"]);
    });

    test("undo leaves alone the places that named the new path before, and waits while the old name is taken", async () => {
        const text = `["${NEW_IMAGE}", "${IMAGE_PATH}"]`, fixture = await openedUsed({[USER]: text}), {files, panel, prompts, workspace} = fixture;
        prompts.choiceAnswer = UPDATE;
        await panel.rename(IMAGE_PATH);
        files.put(IMAGE_PATH, "another");
        await workspace.undoLast();
        expect([workspace.status, workspace.undo.undoLabel, files.text(NEW_IMAGE)]).toEqual([{level: "error", text: `${IMAGE_PATH} already exists`}, "Rename", "png"]);
        await files.remove(IMAGE_PATH);
        for (let round = 0; round < 2; round++) {
            await workspace.undoLast();
            expect(textsOf(fixture, USER, IMAGE_PATH)).toEqual([text, "png"]);
            await workspace.redoLast();
            expect(textsOf(fixture, USER, IMAGE_PATH)).toEqual([`["${NEW_IMAGE}", "${NEW_IMAGE}"]`, undefined]);
        }
        files.put(USER, text);
        await workspace.undoLast();
        expect(files.text(USER)).toBe(`["${IMAGE_PATH}", "${IMAGE_PATH}"]`);
        await workspace.redoLast();
        expect(files.text(USER)).toBe(text);
    });

    test("several items move with one question, one request and one undo step, and a file that uses two of them is written once", async () => {
        const settings = `${IMAGE_PATH}.sprite.json`, fixture = await openedUsed({...USED, [settings]: `{"of": "${IMAGE_PATH}"}`}), {files, panel, prompts, workspace} = fixture;
        prompts.choiceAnswer = UPDATE;
        await panel.moveInto([IMAGE_PATH, "art/sprites"], "audio");
        expect(asked(fixture)).toEqual([["Move", "Move 2 items into audio?", {heading: "Used by 2 files:", lines: [USER, BOTH_USER]}, ["[Move and Update]", "Move Only"]]]);
        expect(textsOf(fixture, BOTH_USER, `audio/hero.png.sprite.json`)).toEqual(["[\"audio/hero.png\", \"audio/sprites/coin.png\"]", `{"of": "${IMAGE_PATH}"}`]);
        expect([files.log.filter(line => line.startsWith("update")), workspace.undo.undoLabel, workspace.undo.depth]).toEqual([[`update ${USER}`, `update ${BOTH_USER}`], "Move 2 items", 1]);
        await workspace.undoLast();
        expect(textsOf(fixture, USER, BOTH_USER, IMAGE_PATH, COIN)).toEqual([USED[USER], USED[BOTH_USER], "png", "png"]);
        await panel.moveInto([IMAGE_PATH], "");
        expect([prompts.askedChoices[1].message, files.text(BOTH_USER)]).toEqual([`Move ${IMAGE_PATH} into the project folder?`, `["hero.png", "${COIN}"]`]);
    });

    test("renaming a folder updates the paths of every file in it", async () => {
        const fixture = await openedUsed(), {panel, prompts} = fixture;
        prompts.textAnswer = "pictures";
        prompts.choiceAnswer = UPDATE;
        await panel.rename("art");
        expect(textsOf(fixture, USER, BOTH_USER)).toEqual(["{\"skin\":  \"pictures/hero.png\"}", "[\"pictures/hero.png\", \"pictures/sprites/coin.png\"]"]);
    });

    test("while the game runs only Rename Only is offered, with the reason, and a game started during the question stops the update", async () => {
        const fixture = await openedUsed(), {files, panel, prompts, workspace} = fixture;
        workspace.mode = "play";
        await panel.rename(IMAGE_PATH);
        expect(asked(fixture)).toEqual([["Rename", `Rename ${IMAGE_PATH} to player.png? ${UPDATES_WHILE_STOPPED_TEXT}`, {heading: "Used by 2 files:", lines: [USER, BOTH_USER]}, ["Rename Only"]]]);
        workspace.mode = "edit";
        prompts.askForChoice = async () => {
            workspace.mode = "play";
            return UPDATE as never;
        };
        await panel.rename(IMAGE_PATH);
        expect([files.files.has(IMAGE_PATH), workspace.status]).toEqual([true, {level: "error", text: STARTED_MEANWHILE_TEXT}]);
    });

    test("a file that changed while the question was open stops everything and is named", async () => {
        const fixture = await openedUsed(), {files, panel, prompts, workspace} = fixture;
        prompts.askForChoice = async () => {
            files.put(USER, `{"skin": "${IMAGE_PATH}", "more": 1}`);
            return UPDATE as never;
        };
        await panel.rename(IMAGE_PATH);
        expect([files.files.has(IMAGE_PATH), files.text(BOTH_USER), workspace.undo.canUndo, workspace.status]).toEqual([true, USED[BOTH_USER], false, {level: "error", text: `${USER} changed in the meantime; nothing was renamed or moved`}]);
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

    test("Delete, F2, Enter, Ctrl+D and Ctrl+A map to the panel's key actions, by the engine's key names or the browser's", () => {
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
        expect(shown(fixture)).toEqual(["folder art", "folder tools"]);
        fixture.panel.openFolder("tools");
        expect(shown(fixture)).toEqual(["folder tools/generated"]);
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
