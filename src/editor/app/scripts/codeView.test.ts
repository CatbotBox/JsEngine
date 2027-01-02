import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key} from "@jsengine/engine/input";
import {UiFocus, UiTextField} from "@jsengine/engine/ui";
import {UiCodeArea} from "@jsengine/engine/ui/codeArea";
import {CodeViewTestWorld} from "./codeViewTestHarness";

const PLAYER = "scripts/player.ts", ENEMY = "scripts/enemy.ts";
const CTRL = {ctrl: true}, SHIFT = {shift: true};

describe("the Code panel", () => {
    let app: CodeViewTestWorld;

    beforeEach(async () => {
        app = new CodeViewTestWorld(new MemoryPlatform(), "pixels");
        await app.open(PLAYER, "let speed = 1;\nlet Speed = 2;\n");
    });

    afterEach(() => app.project.dispose());

    function shownText(): string {
        return app.component(app.area, UiTextField).text;
    }

    test("an opened file is shown and focused; typing marks its tab and Ctrl+S saves it", async () => {
        expect([shownText(), app.world.resources.get(UiFocus).focused]).toEqual(["let speed = 1;\nlet Speed = 2;\n", app.area]);
        await app.type("// ");
        expect([app.shownTexts().some(text => text.startsWith("player.ts") && text !== "player.ts"), app.files.text(PLAYER)?.startsWith("//")]).toEqual([true, false]);
        await app.tap(Key.S, CTRL);
        expect([app.shownTexts().includes("player.ts"), app.files.text(PLAYER)?.startsWith("// let")]).toEqual([true, true]);
    });

    test("each file keeps its own text, caret and undo steps", async () => {
        await app.type("a");
        await app.open(ENEMY, "enemy");
        await app.type("b");
        expect(shownText()).toBe("benemy");
        app.project.code.show(PLAYER);
        await app.settled();
        await app.tap(Key.Z, CTRL);
        expect(shownText().startsWith("let speed")).toBe(true);
        await app.tap(Key.Z, CTRL);
        expect(shownText().startsWith("let speed")).toBe(true);
        app.project.code.show(ENEMY);
        await app.settled();
        expect(shownText()).toBe("benemy");
    });

    test("Ctrl+F finds while typing, Enter goes on, and Escape returns to the text", async () => {
        await app.tap(Key.F, CTRL);
        await app.type("speed");
        await app.settled();
        const {editing} = app.project.code.active!;
        expect([editing.selectionStart, editing.selectionEnd, app.shownTexts().includes("1 of 2")]).toEqual([4, 9, true]);
        await app.tap(Key.Enter);
        expect([editing.selectionStart, app.shownTexts().includes("2 of 2")]).toEqual([19, true]);
        await app.tap(Key.Enter, SHIFT);
        expect(editing.selectionStart).toBe(4);
        await app.click(app.entityNamed("codeFindCase"));
        await app.settled();
        expect(app.shownTexts().includes("1 of 1")).toBe(true);
        await app.focus(app.entityNamed("codeFindText"));
        await app.tap(Key.Escape);
        expect([app.project.code.finding, app.world.resources.get(UiFocus).focused]).toEqual([false, app.area]);
    });

    test("Replace changes the shown match and goes on, Replace All changes the rest in one step", async () => {
        await app.tap(Key.H, CTRL);
        await app.type("speed");
        await app.settled();
        await app.focus(app.entityNamed("codeReplaceText"));
        await app.type("pace");
        await app.click(app.entityNamed("codeReplace"));
        await app.settled();
        expect(shownText()).toBe("let pace = 1;\nlet Speed = 2;\n");
        await app.click(app.entityNamed("codeReplaceAll"));
        await app.settled();
        expect(shownText()).toBe("let pace = 1;\nlet pace = 2;\n");
    });

    test("an error is marked in the open file and opens a closed one at its line", async () => {
        app.project.code.report([`${PLAYER}:2:5 no Speed here`]);
        await app.settled();
        expect([app.component(app.area, UiCodeArea).marks.map(({line}) => line), app.shownTexts().some(text => text.includes("1 error"))]).toEqual([[1], true]);
        app.project.code.openAt({path: PLAYER, line: 1, column: 4});
        await app.settled();
        expect([app.project.code.active?.editing.caret, app.shownTexts().some(text => text.includes("Line 2, Column 5") && text.includes("no Speed here"))]).toEqual([19, true]);
    });

    test("closing an unsaved file asks first", async () => {
        await app.type("x");
        void app.project.code.close(PLAYER);
        await app.settled();
        expect([app.shownTexts().includes("Unsaved changes"), app.project.code.documents?.paths]).toEqual([true, [PLAYER]]);
    });
});
