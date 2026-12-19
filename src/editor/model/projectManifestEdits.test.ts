import {describe, expect, test} from "../../engine/testing/harness";
import {validateProjectManifest} from "../../engine/project/projectManifest";
import {
    checkManifestDraft,
    isManifestDraftDirty,
    manifestProblemArea,
    manifestStartScene,
    manifestTextWithDraft,
    manifestWithResource,
    manifestWithStartScene,
    openManifestDraft,
} from "./projectManifestEdits";
import type {ManifestDraft, SplashDraft, TargetDraft} from "./projectManifestEdits";

const MAIN = "scenes/main.scene.json";
const LEVEL = "scenes/level.scene.json";
const CRLF_MANIFEST = "{\r\n  \"name\": \"Swarm\",\r\n  \"startScene\": \"scenes/main.scene.json\",\r\n  \"resources\": [\r\n    {\r\n      \"type\": \"InputMap\",\r\n      \"path\": \"assets/input.asset.json\"\r\n    }\r\n  ]\r\n}\r\n";
const BARE_MANIFEST = "{\n    \"name\": \"Starter\",\n    \"entry\": \"project.ts\"\n}";
const TUNED_MANIFEST = [
    "{",
    "\t\"name\": \"Tuned\",",
    "\t\"editorExtensions\": \"editor/extensions.ts\",",
    "\t\"schemas\": {",
    "\t\t\"exclude\": [",
    "\t\t\t\"DebugTag\"",
    "\t\t],",
    "\t\t\"note\": \"kept by hand\"",
    "\t},",
    "\t\"targets\": {",
    "\t\t\"web\": {",
    "\t\t\t\"backend\": \"gpu\",",
    "\t\t\t\"pixelScale\": 2",
    "\t\t},",
    "\t\t\"terminal\": {}",
    "\t},",
    "\t\"custom\": [1, 2]",
    "}",
].join("\n");
const UNSET: TargetDraft = {declared: true, backend: "", pixelScale: ""};
const NO_SPLASH_DRAFT: SplashDraft = {mode: "off", image: "", text: "", durationMs: "", skippable: true};
const LOGO = "art/logo.png";
const SPLASH_MANIFEST = [
    "{",
    "  \"name\": \"Splashy\",",
    "  \"splash\": {\"image\": \"art/logo.png\", \"durationMs\": 3000},",
    "  \"custom\": true",
    "}",
].join("\n");

function draftOf(text: string): ManifestDraft {
    const opened = openManifestDraft(text);
    if (!opened.ok) throw new Error(opened.problems.join("; "));
    return opened.draft;
}

function edited(text: string, change: (draft: ManifestDraft) => ManifestDraft): string {
    return manifestTextWithDraft(text, change(draftOf(text)));
}

function parsed(text: string): {[key: string]: unknown} {
    return JSON.parse(text) as {[key: string]: unknown};
}

describe("project manifest start scene edits", () => {
    test("setting the start scene keeps every other key, the key order, the indent and the line ends", () => {
        const edit = manifestWithStartScene(CRLF_MANIFEST, LEVEL);
        expect(edit.ok).toBe(true);
        if (!edit.ok) return;
        expect(edit.text).toBe(CRLF_MANIFEST.replace(MAIN, LEVEL));
        expect(manifestStartScene(edit.text)).toBe(LEVEL);
    });

    test("a manifest without a start scene gains one at the end and stays valid", () => {
        const edit = manifestWithStartScene(BARE_MANIFEST, `./${MAIN}`);
        expect(edit.ok).toBe(true);
        if (!edit.ok) return;
        expect(edit.text).toBe("{\n    \"name\": \"Starter\",\n    \"entry\": \"project.ts\",\n    \"startScene\": \"scenes/main.scene.json\"\n}");
        expect(validateProjectManifest(edit.text).ok).toBe(true);
    });

    test("clearing the start scene removes the key", () => {
        const edit = manifestWithStartScene(CRLF_MANIFEST, null);
        expect(edit.ok && manifestStartScene(edit.text) === null && !edit.text.includes("startScene")).toBe(true);
    });

    test("an invalid manifest or start scene is refused with the validator's problems", () => {
        const broken = manifestWithStartScene("{\"name\": 3}", MAIN);
        expect(broken.ok).toBe(false);
        if (!broken.ok) expect(broken.problems.length > 0).toBe(true);
        const notScene = manifestWithStartScene(BARE_MANIFEST, "prefabs/enemy.prefab.json");
        expect(notScene.ok).toBe(false);
        const outside = manifestWithStartScene(BARE_MANIFEST, "../elsewhere.scene.json");
        expect(outside.ok).toBe(false);
    });

    test("the start scene of a manifest that does not validate reads as none", () => {
        expect(manifestStartScene("not json")).toBe(null);
        expect(manifestStartScene(CRLF_MANIFEST)).toBe(MAIN);
    });
});

describe("project manifest drafts", () => {
    test("an untouched draft writes the file back byte for byte and is not dirty", () => {
        for (const text of [CRLF_MANIFEST, BARE_MANIFEST, TUNED_MANIFEST]) {
            const draft = draftOf(text);
            expect(manifestTextWithDraft(text, draft)).toBe(text);
            expect(isManifestDraftDirty(text, draft)).toBe(false);
        }
    });

    test("a draft reads every field the window edits, targets included", () => {
        const draft = draftOf(TUNED_MANIFEST);
        expect(draft.name).toBe("Tuned");
        expect(draft.entry).toBe(null);
        expect(draft.startScene).toBe("");
        expect(draft.schemasExclude).toEqual(["DebugTag"]);
        expect(draft.targets).toEqual({
            web: {declared: true, backend: "gpu", pixelScale: "2"},
            window: {declared: false, backend: "", pixelScale: ""},
            terminal: {declared: true, backend: "", pixelScale: ""},
        });
        expect(draftOf(CRLF_MANIFEST).targets).toEqual({web: UNSET, window: UNSET, terminal: UNSET});
    });

    test("renaming keeps the key order, the indent, the line ends and every key the window does not edit", () => {
        const renamed = edited(CRLF_MANIFEST, draft => ({...draft, name: "  Swarm Deluxe "}));
        expect(renamed).toBe(CRLF_MANIFEST.replace("\"Swarm\"", "\"Swarm Deluxe\""));
        const tuned = edited(TUNED_MANIFEST, draft => ({...draft, name: "Retuned"}));
        expect(tuned.split("\n")[1]).toBe("\t\"name\": \"Retuned\",");
        expect(Object.keys(parsed(tuned))).toEqual(["name", "editorExtensions", "schemas", "targets", "custom"]);
        expect(parsed(tuned).custom).toEqual([1, 2]);
        expect(tuned.includes("\r\n")).toBe(false);
    });

    test("the entry switches between the generated bootstrap and an own module", () => {
        const own = edited(CRLF_MANIFEST, draft => ({...draft, entry: "src/main.ts"}));
        expect(Object.keys(parsed(own))).toEqual(["name", "startScene", "resources", "entry"]);
        expect(parsed(own).entry).toBe("src/main.ts");
        const generated = edited(BARE_MANIFEST, draft => ({...draft, entry: null}));
        expect(generated).toBe("{\n    \"name\": \"Starter\"\n}");
    });

    test("targets are written only when they say more than the default, in target order", () => {
        const withoutTerminal = edited(CRLF_MANIFEST, draft => ({...draft, targets: {...draft.targets, terminal: {...UNSET, declared: false}}}));
        expect(parsed(withoutTerminal).targets).toEqual({web: {}, window: {}});
        const webGpu = edited(CRLF_MANIFEST, draft => ({...draft, targets: {...draft.targets, web: {declared: true, backend: "gpu", pixelScale: " 3 "}}}));
        expect(parsed(webGpu).targets).toEqual({web: {backend: "gpu", pixelScale: 3}, window: {}, terminal: {}});
        const everyTargetPlain = edited(TUNED_MANIFEST, draft => ({...draft, targets: {web: UNSET, window: UNSET, terminal: UNSET}}));
        expect(Object.keys(parsed(everyTargetPlain)).includes("targets")).toBe(false);
    });

    test("editing the render targets keeps the server target the window does not show", () => {
        const withServer = JSON.stringify({name: "Online", targets: {web: {}, server: {port: 9000}}}, null, 2);
        expect(draftOf(withServer).targets).toEqual({web: UNSET, window: {...UNSET, declared: false}, terminal: {...UNSET, declared: false}});
        const withTerminal = edited(withServer, draft => ({...draft, targets: {...draft.targets, terminal: UNSET}}));
        expect(parsed(withTerminal).targets).toEqual({web: {}, terminal: {}, server: {port: 9000}});
        const everyTargetPlain = edited(withServer, draft => ({...draft, targets: {web: UNSET, window: UNSET, terminal: UNSET}}));
        expect(parsed(everyTargetPlain).targets).toEqual({web: {}, window: {}, terminal: {}, server: {port: 9000}});
        expect(isManifestDraftDirty(withServer, draftOf(withServer))).toBe(false);
    });

    test("exclude and keep lists are trimmed, drop blank rows, and disappear when emptied while other keys stay", () => {
        const listed = edited(CRLF_MANIFEST, draft => ({...draft, systemsExclude: [" DebugSystem ", ""], keep: ["Enemy", "  "]}));
        expect(parsed(listed).systems).toEqual({exclude: ["DebugSystem"]});
        expect(parsed(listed).keep).toEqual(["Enemy"]);
        const cleared = edited(TUNED_MANIFEST, draft => ({...draft, schemasExclude: []}));
        expect(parsed(cleared).schemas).toEqual({note: "kept by hand"});
        const blankRow = draftOf(CRLF_MANIFEST);
        expect(isManifestDraftDirty(CRLF_MANIFEST, {...blankRow, keep: [""]})).toBe(false);
    });

    test("the systems include and exclude lists open from the file and edit side by side in one systems object", () => {
        const text = JSON.stringify({name: "Game", systems: {include: ["MotionSystem"], exclude: ["DebugSystem"]}}, null, 2);
        expect([draftOf(text).systemsInclude, draftOf(text).systemsExclude]).toEqual([["MotionSystem"], ["DebugSystem"]]);
        const both = edited(CRLF_MANIFEST, draft => ({...draft, systemsInclude: [" MotionSystem ", ""], systemsExclude: ["DebugSystem"]}));
        expect(parsed(both).systems).toEqual({include: ["MotionSystem"], exclude: ["DebugSystem"]});
        const includeCleared = edited(text, draft => ({...draft, systemsInclude: [], systemsExclude: ["DebugSystem", "CheatSystem"]}));
        expect(parsed(includeCleared).systems).toEqual({exclude: ["DebugSystem", "CheatSystem"]});
        const bothCleared = edited(text, draft => ({...draft, systemsInclude: [], systemsExclude: []}));
        expect(Object.keys(parsed(bothCleared)).includes("systems")).toBe(false);
        expect(isManifestDraftDirty(text, {...draftOf(text), systemsInclude: ["MotionSystem", " "]})).toBe(false);
    });

    test("a field written in another form keeps that form until it is edited", () => {
        const text = "{\"name\": \"Game\", \"entry\": \"./src/game.ts\", \"keep\": [\"A\"]}";
        const renamed = edited(text, draft => ({...draft, name: "Other"}));
        expect(parsed(renamed).entry).toBe("./src/game.ts");
    });

    test("problems come back by the field they name, and a valid draft has none", () => {
        const draft = draftOf(CRLF_MANIFEST);
        const check = checkManifestDraft(CRLF_MANIFEST, {
            ...draft,
            name: " ",
            entry: "src/missing.ts",
            startScene: "scenes/level.json",
            targets: {...draft.targets, web: {declared: true, backend: "gpu", pixelScale: "big"}, terminal: {declared: true, backend: "pixels", pixelScale: ""}},
            keep: ["Enemy"],
        }, path => path === "src/game.ts");
        expect(check.valid).toBe(false);
        expect([...check.problems.keys()].sort()).toEqual(["entry", "name", "startScene", "targets.terminal", "targets.web"]);
        expect(check.problems.get("targets.web")?.[0].startsWith(`"targets.web.pixelScale" must be a whole number`)).toBe(true);
        const valid = checkManifestDraft(CRLF_MANIFEST, draft);
        expect(valid.valid && valid.problems.size === 0 && valid.text === CRLF_MANIFEST).toBe(true);
    });

    test("a draft with no target names that problem under targets", () => {
        const draft = draftOf(CRLF_MANIFEST);
        const none: TargetDraft = {...UNSET, declared: false};
        const check = checkManifestDraft(CRLF_MANIFEST, {...draft, targets: {web: none, window: none, terminal: none}});
        expect(check.problems.get("targets")?.[0].startsWith(`"targets" lists no target`)).toBe(true);
    });

    test("problem areas follow the quoted key a problem starts with", () => {
        expect(manifestProblemArea(`"schemas.exclude[0]" must be a non-empty type name, got ""`)).toBe("schemasExclude");
        expect(manifestProblemArea(`"keep[1]" must be a non-empty type name, got 3`)).toBe("keep");
        expect(manifestProblemArea(`"systems.include[0]" must be a non-empty type name, got ""`)).toBe("systemsInclude");
        expect(manifestProblemArea(`"systems.exclude[0]" must be a non-empty type name, got ""`)).toBe("systemsExclude");
        expect(manifestProblemArea(`"systems" must be an object {"include": [type names], "exclude": [type names]} when present, got 3`)).toBe("systemsExclude");
        expect(manifestProblemArea(`"schemas.include" is not a setting`)).toBe("schemasExclude");
        expect(manifestProblemArea(`"targets.mobile" is not a target; the targets are web, window, terminal`)).toBe("targets");
        expect(manifestProblemArea(`"resources[0].type" must name a registered resource type`)).toBe("general");
        expect(manifestProblemArea("jsengine.project.json is not valid JSON: Unexpected token")).toBe("general");
    });

    test("only a JSON object opens as a draft", () => {
        expect(openManifestDraft("not json").ok).toBe(false);
        expect(openManifestDraft("[1]").ok).toBe(false);
        expect(openManifestDraft("{\"name\": 3}").ok).toBe(true);
    });

    test("a resource binding is appended with its path normalised", () => {
        const edit = manifestWithResource(BARE_MANIFEST, {type: "InputMap", path: "./assets/input.asset.json"});
        expect(edit.ok).toBe(true);
        if (!edit.ok) return;
        expect(parsed(edit.text).resources).toEqual([{type: "InputMap", path: "assets/input.asset.json"}]);
        const second = manifestWithResource(CRLF_MANIFEST, {type: "Tuning", path: "assets/tuning.asset.json"});
        expect(second.ok && (parsed(second.text).resources as unknown[]).length === 2).toBe(true);
    });
});

describe("project manifest splash drafts", () => {
    function splashOf(value: unknown): SplashDraft {
        return draftOf(JSON.stringify(value === undefined ? {name: "Game"} : {name: "Game", splash: value})).splash;
    }

    function splashWritten(text: string, change: (splash: SplashDraft) => SplashDraft): unknown {
        return parsed(edited(text, draft => ({...draft, splash: change(draft.splash)}))).splash;
    }

    test("each manifest form reads into its mode, with the fields it names", () => {
        expect(splashOf(undefined)).toEqual(NO_SPLASH_DRAFT);
        expect(splashOf(false)).toEqual(NO_SPLASH_DRAFT);
        expect(splashOf(true)).toEqual({...NO_SPLASH_DRAFT, mode: "credit"});
        expect(splashOf({durationMs: 1500, skippable: false})).toEqual({mode: "credit", image: "", text: "", durationMs: "1500", skippable: false});
        expect(splashOf({image: LOGO})).toEqual({...NO_SPLASH_DRAFT, mode: "custom", image: LOGO});
        expect(splashOf({text: "A game by Studio", durationMs: 3000})).toEqual({...NO_SPLASH_DRAFT, mode: "custom", text: "A game by Studio", durationMs: "3000"});
    });

    test("an untouched splash writes the file back byte for byte", () => {
        for (const value of [true, false, {}, {durationMs: 2000}, {image: LOGO, skippable: true}]) {
            const text = JSON.stringify({name: "Game", splash: value}, null, 2);
            expect(manifestTextWithDraft(text, draftOf(text))).toBe(text);
            expect(isManifestDraftDirty(text, draftOf(text))).toBe(false);
        }
        expect(manifestTextWithDraft(SPLASH_MANIFEST, draftOf(SPLASH_MANIFEST))).toBe(SPLASH_MANIFEST);
    });

    test("Off removes the key and never writes false", () => {
        expect(Object.keys(parsed(edited(SPLASH_MANIFEST, draft => ({...draft, splash: {...draft.splash, mode: "off"}}))))).toEqual(["name", "custom"]);
        const credit = JSON.stringify({name: "Game", splash: true}, null, 2);
        expect(edited(credit, draft => ({...draft, splash: NO_SPLASH_DRAFT}))).toBe(JSON.stringify({name: "Game"}, null, 2));
        expect(isManifestDraftDirty(BARE_MANIFEST, {...draftOf(BARE_MANIFEST), splash: {...NO_SPLASH_DRAFT, durationMs: "4000", skippable: false}})).toBe(false);
    });

    test("the credit with the default duration and skipping writes true, otherwise only what differs", () => {
        expect(splashWritten(BARE_MANIFEST, splash => ({...splash, mode: "credit"}))).toBe(true);
        expect(splashWritten(BARE_MANIFEST, splash => ({...splash, mode: "credit", durationMs: " 2000 "}))).toBe(true);
        expect(splashWritten(BARE_MANIFEST, splash => ({...splash, mode: "credit", durationMs: "1500"}))).toEqual({durationMs: 1500});
        expect(splashWritten(BARE_MANIFEST, splash => ({...splash, mode: "credit", skippable: false}))).toEqual({skippable: false});
        expect(splashWritten(SPLASH_MANIFEST, splash => ({...splash, mode: "credit"}))).toEqual({durationMs: 3000});
    });

    test("Custom writes only the fields that are set or not default, trimmed", () => {
        expect(splashWritten(BARE_MANIFEST, splash => ({...splash, mode: "custom", image: LOGO, text: "  By Studio ", durationMs: "2000"}))).toEqual({image: LOGO, text: "By Studio"});
        expect(splashWritten(BARE_MANIFEST, splash => ({...splash, mode: "custom", text: "Hi", durationMs: "2500.5", skippable: false}))).toEqual({text: "Hi", durationMs: 2500.5, skippable: false});
        expect(splashWritten(BARE_MANIFEST, splash => ({...splash, mode: "custom"}))).toEqual({});
        expect(splashWritten(SPLASH_MANIFEST, splash => ({...splash, text: "Studio"}))).toEqual({image: LOGO, text: "Studio", durationMs: 3000});
    });

    test("switching modes keeps the typed values in the draft but writes only the shown mode's fields", () => {
        const custom = {...draftOf(BARE_MANIFEST).splash, mode: "custom" as const, image: LOGO, text: "Studio", durationMs: "1000"};
        const credit = {...custom, mode: "credit" as const};
        expect(parsed(manifestTextWithDraft(BARE_MANIFEST, {...draftOf(BARE_MANIFEST), splash: credit})).splash).toEqual({durationMs: 1000});
        expect(parsed(manifestTextWithDraft(BARE_MANIFEST, {...draftOf(BARE_MANIFEST), splash: {...credit, mode: "custom"}})).splash).toEqual({image: LOGO, text: "Studio", durationMs: 1000});
    });

    test("a splash edit keeps every other key, the key order, the indent and the line ends", () => {
        const added = edited(CRLF_MANIFEST, draft => ({...draft, splash: {...draft.splash, mode: "credit"}}));
        expect(added).toBe(CRLF_MANIFEST.replace("\r\n  ]\r\n}", "\r\n  ],\r\n  \"splash\": true\r\n}"));
        const retimed = edited(SPLASH_MANIFEST, draft => ({...draft, splash: {...draft.splash, durationMs: "4000"}}));
        expect(Object.keys(parsed(retimed))).toEqual(["name", "splash", "custom"]);
        expect(parsed(retimed).custom).toBe(true);
    });

    test("splash problems come back under the splash field they name", () => {
        const draft = draftOf(BARE_MANIFEST);
        const check = checkManifestDraft(BARE_MANIFEST, {
            ...draft,
            entry: null,
            splash: {mode: "custom", image: "art/missing.png", text: "Studio", durationMs: "99999", skippable: true},
        }, path => path === LOGO);
        expect([...check.problems.keys()].sort()).toEqual(["splash.durationMs", "splash.image"]);
        expect(check.problems.get("splash.durationMs")?.[0].startsWith(`"splash.durationMs" must be a number of milliseconds`)).toBe(true);
        expect(manifestProblemArea(`"splash.text" must be a non-empty string, got 3`)).toBe("splash.text");
        expect(manifestProblemArea(`"splash.skippable" must be true or false, got "no"`)).toBe("splash.skippable");
        expect(manifestProblemArea(`"splash.colour" is not a splash setting; the settings are image, text, durationMs, skippable`)).toBe("splash");
        expect(manifestProblemArea(`"splash" must be true, false or an object, got 3`)).toBe("splash");
        const valid = checkManifestDraft(BARE_MANIFEST, {...draft, entry: null, splash: {...NO_SPLASH_DRAFT, mode: "custom", image: LOGO}}, path => path === LOGO);
        expect([valid.valid, parsed(valid.text).splash]).toEqual([true, {image: LOGO}]);
    });
});
