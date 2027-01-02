import {describe, expect, test} from "../../../engine/testing/harness";
import {RecordingEditorPrompts} from "../editorWorkspaceTestHarness";
import {FILE_CONFLICT_TITLE} from "../fileConflicts";
import {LoadedFileVersions} from "../loadedFileVersions";
import {MemoryProjectTree} from "../memoryProjectTree";
import {NOT_TEXT_PROBLEM} from "./codeDocument";
import {CodeDocuments, UNSAVED_CODE_TITLE} from "./codeDocuments";

const PLAYER = "scripts/player.ts", ENEMY = "scripts/enemy.ts";
const PLAYER_TEXT = "let a = 1;\nlet b = 2;\n";

function fixture() {
    const files = new MemoryProjectTree(), prompts = new RecordingEditorPrompts(), notices: string[] = [];
    files.put(PLAYER, PLAYER_TEXT);
    files.put(ENEMY, "let c = 3;\n");
    const documents = new CodeDocuments({fileVersions: new LoadedFileVersions(), prompts, files: () => files, notice: (level, text) => notices.push(`${level}: ${text}`)});
    const changeOnDisk = async (path: string, text: string): Promise<void> => {
        files.put(path, text);
        files.announce([path]);
        await documents.whenSettled();
    };
    return {files, prompts, notices, documents, changeOnDisk};
}

describe("the open code files", () => {
    test("a file opens once, typing marks it unsaved, and saving writes it", async () => {
        const {files, documents} = fixture(), player = await documents.open(PLAYER);
        await documents.open(ENEMY);
        expect([await documents.open(`./${PLAYER}`) === player, documents.paths, documents.active?.path]).toEqual([true, [PLAYER, ENEMY], PLAYER]);
        player.editing.insert("// ");
        expect([documents.anyDirty, documents.unsavedPaths]).toEqual([true, [PLAYER]]);
        expect([await player.save(), documents.anyDirty, files.text(PLAYER)]).toEqual([true, false, `// ${PLAYER_TEXT}`]);
    });

    test("line breaks and the byte order mark of the file are kept", async () => {
        const {files, documents} = fixture();
        files.put(PLAYER, "\ufeffa\r\nb\r\n");
        const player = await documents.open(PLAYER);
        expect([player.editing.text, player.dirty]).toEqual(["a\nb\n", false]);
        player.editing.insert("x");
        await player.save();
        expect([...files.files.get(PLAYER)!]).toEqual([...new TextEncoder().encode("\ufeffxa\r\nb\r\n")]);
    });

    test("a file that is not text does not open and cannot be overwritten", async () => {
        const {files, documents} = fixture();
        files.put(PLAYER, new Uint8Array([0xff, 0xfe, 0x41]));
        const player = await documents.open(PLAYER);
        player.editing.insert("x");
        expect([player.problem, player.dirty, await player.save(), files.files.get(PLAYER)?.length]).toEqual([NOT_TEXT_PROBLEM, false, false, 3]);
    });

    test("an unchanged file follows the disk and Undo brings the old text back", async () => {
        const {documents, changeOnDisk} = fixture(), player = await documents.open(PLAYER);
        await changeOnDisk(PLAYER, "theirs");
        expect([player.editing.text, player.dirty]).toEqual(["theirs", false]);
        player.editing.undo();
        expect([player.editing.text, player.dirty]).toEqual([PLAYER_TEXT, true]);
    });

    test("a changed file keeps both sides: cancel keeps mine open, reload takes theirs and Undo brings mine back, overwrite saves mine", async () => {
        const {files, prompts, documents, changeOnDisk} = fixture(), player = await documents.open(PLAYER);
        player.editing.insert("mine ");
        await changeOnDisk(PLAYER, "theirs");
        const mine = player.editing.text;
        expect([player.changedOnDisk, mine]).toEqual([true, `mine ${PLAYER_TEXT}`]);
        prompts.choiceAnswer = undefined;
        expect([await player.save(), player.editing.text, files.text(PLAYER), prompts.askedTitles]).toEqual([false, mine, "theirs", [FILE_CONFLICT_TITLE]]);
        prompts.choiceAnswer = "reload";
        expect([await player.save(), player.editing.text, player.dirty]).toEqual([false, "theirs", false]);
        player.editing.undo();
        expect(player.editing.text).toBe(mine);
        await changeOnDisk(PLAYER, "theirs again");
        prompts.choiceAnswer = "overwrite";
        expect([await player.save(), files.text(PLAYER)]).toEqual([true, mine]);
    });

    test("closing an unsaved file asks, and a removed file closes only when nothing is lost", async () => {
        const {files, prompts, documents} = fixture(), player = await documents.open(PLAYER), enemy = await documents.open(ENEMY);
        player.editing.insert("x");
        expect([await documents.close(PLAYER), prompts.askedTitles]).toEqual([false, [UNSAVED_CODE_TITLE]]);
        prompts.choiceAnswer = "save";
        expect([await documents.close(PLAYER), files.text(PLAYER), documents.active]).toEqual([true, `x${PLAYER_TEXT}`, enemy]);
        enemy.editing.insert("y");
        prompts.choiceAnswer = undefined;
        files.files.delete(ENEMY);
        files.announce([ENEMY]);
        await new Promise(resolve => setTimeout(resolve, 0));
        expect([documents.paths, prompts.askedTitles.length]).toEqual([[ENEMY], 3]);
    });

    test("kept changes come back unsaved", async () => {
        const first = fixture(), second = fixture();
        (await first.documents.open(PLAYER)).editing.insert("kept ");
        const [kept] = first.documents.changesToKeep();
        await second.documents.restoreChanges(kept);
        expect([second.documents.active?.editing.text, second.documents.anyDirty]).toEqual([`kept ${PLAYER_TEXT}`, true]);
    });

    test("errors mark their lines and move with them until the next report", async () => {
        const {documents} = fixture(), player = await documents.open(PLAYER);
        documents.report([`${PLAYER}:2:5 b is wrong`, `${ENEMY}:1:1: c is wrong`, "something else"]);
        expect(player.marks.map(({line, column, message}) => [line, column, message])).toEqual([[1, 4, "b is wrong"]]);
        player.editing.insertLineBreak();
        expect(player.marks.map(({line}) => line)).toEqual([2]);
        expect((await documents.open(ENEMY)).marks.length).toBe(1);
        documents.report([]);
        expect(player.marks).toEqual([]);
    });
});
