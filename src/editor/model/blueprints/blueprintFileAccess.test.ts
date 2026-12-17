import {describe, expect, test} from "../../../engine/testing/harness";
import {MemoryProjectTree} from "../memoryProjectTree";
import {readBlueprint, savedTextOf} from "./blueprintFileAccess";
import {GRAPH_PATH, sampleText} from "./blueprintTestGraph";

describe("blueprint file access", () => {
    test("a file reads as its state with its save form, however its JSON was laid out", async () => {
        const files = new MemoryProjectTree();
        await files.write(GRAPH_PATH, JSON.stringify(JSON.parse(sampleText())));
        const loaded = await readBlueprint(files, GRAPH_PATH);
        expect([loaded.text, loaded.state.editorNote, savedTextOf(JSON.stringify(JSON.parse(sampleText())), GRAPH_PATH)]).toEqual([sampleText(), "kept", sampleText()]);
    });

    test("text that is no blueprint has no save form and fails to read with the reason", async () => {
        const files = new MemoryProjectTree();
        await files.write(GRAPH_PATH, "{\"format\": \"jsengine-blueprint\", \"version\": 1, \"component\": {}}");
        expect(savedTextOf("nope", GRAPH_PATH)).toBeUndefined();
        let problem = "";
        await readBlueprint(files, GRAPH_PATH).catch((error: Error) => problem = error.message);
        expect(problem).toBe(`Blueprint "${GRAPH_PATH}": component.name must be a non-empty string, got nothing`);
    });
});
