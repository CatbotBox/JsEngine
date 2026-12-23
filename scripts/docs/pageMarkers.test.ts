import {readFileSync} from "fs";
import {join} from "path";
import {parseMarkdown} from "../../src/engine/markdown";
import {describe, expect, test} from "../../src/engine/testing/harness";
import {codeMarkerOf, exampleMarkerOf, markedCode, markerProblems} from "./pageMarkers";
import {stalePages, syncPages, withMarkedCode} from "./syncCode";
import {COUNTER_SCRIPT, withDocs} from "./testing/docsFixture";

const SCRIPT = "examples/counter/scripts/counter.ts";
const SCENE = "examples/counter/scenes/main.scene.json";

function codeOf(marker: string): string {
    let code = "";
    withDocs({}, ({docsFolder}) => {
        code = markedCode(docsFolder, codeMarkerOf(`code: ${marker}`)!);
    });
    return code;
}

function problemsOf(page: string): readonly string[] {
    let problems: readonly string[] = [];
    withDocs({}, ({docsFolder}) => {
        problems = markerProblems(docsFolder, parseMarkdown(page));
    });
    return problems;
}

describe("code markers", () => {
    test("a file without a part gives its whole text", () => {
        expect(codeOf(SCRIPT)).toBe(COUNTER_SCRIPT.trimEnd());
    });

    test("names give their declarations with export kept, and members without their indentation", () => {
        expect(codeOf(`${SCRIPT}#STEP`)).toBe("const STEP = 2;");
        expect(codeOf(`${SCRIPT}#Counter, STEP`)).toBe("export class Counter extends Component {\n    public count = 1;\n    public readonly fixed = 3;\n    private _hidden = 0;\n}\n\nconst STEP = 2;");
        expect(codeOf(`${SCRIPT}#CountingSystem.onUpdate`)).toBe("onUpdate(): void {\n    if (STEP > 1) {\n        this.count();\n    }\n}");
    });

    test("a JSON pointer gives that value, indented by two spaces", () => {
        expect(codeOf(`${SCENE}#/entities/1/components/a~1b`)).toBe("{\n  \"x\": 1\n}");
    });

    test("anything that is missing or private is named", () => {
        expect(() => codeOf(`${SCRIPT}#Missing`)).toThrow("declares no Missing");
        expect(() => codeOf(`${SCRIPT}#Counter.missing`)).toThrow("declares no Counter.missing");
        expect(() => codeOf(`${SCENE}#/entities/5`)).toThrow("has nothing at /entities/5");
        expect(() => codeOf(`${SCENE}#entities`)).toThrow("is written #/key/0/key");
        expect(() => codeOf("examples/none.ts")).toThrow("not a public file");
        expect(() => codeOf("../README.md")).toThrow("not a public file");
        expect(() => codeOf("plans/secret.md")).toThrow("not a public file");
    });

    test("a marker stands at the top level, directly before a code fence", () => {
        expect(problemsOf(`<!-- code: ${SCRIPT}#STEP -->\n\`\`\`ts\n\`\`\``)).toEqual([]);
        expect(problemsOf(`<!-- code: ${SCRIPT}#STEP -->\ntext`)).toEqual([`the code marker of ${SCRIPT} is not directly before a code fence`]);
        expect(problemsOf(`- a\n\n  <!-- code: ${SCRIPT} -->\n  \`\`\`ts\n  \`\`\``)).toEqual(["a marker stands inside a list or a quote; put it at the top level of the page"]);
        expect(problemsOf("<!-- a note: with a colon -->\ntext")).toEqual([]);
    });
});

describe("example markers", () => {
    test("name a folder and the fields that can be changed", () => {
        expect(exampleMarkerOf("example: examples/flock Flock.size Afraid.distanceUnits")).toEqual({
            folder: "examples/flock",
            fields: [{component: "Flock", field: "size"}, {component: "Afraid", field: "distanceUnits"}],
        });
        expect(exampleMarkerOf("a comment")).toBeUndefined();
        expect(() => exampleMarkerOf("example: examples/flock size")).toThrow("is not written Component.field");
    });

    test("the project, its fields and an image without a link must be there", () => {
        expect(problemsOf("<!-- example: examples/counter Counter.count -->\n![A](a.png)")).toEqual([]);
        expect(problemsOf("<!-- example: examples/counter Counter.fixed Counter._hidden Other.count -->\n![A](a.png)")).toEqual([
            "the example examples/counter has no field Counter.fixed that can be changed",
            "the example examples/counter has no field Counter._hidden that can be changed",
            "the example examples/counter has no field Other.count that can be changed",
        ]);
        expect(problemsOf("<!-- example: examples/none -->\n![A](a.png)")).toEqual(["the example examples/none has no jsengine.project.json"]);
        expect(problemsOf("<!-- example: examples/counter -->\n[![A](a.png)](b.md)")).toEqual(["the example marker of examples/counter is not directly before an image without a link"]);
    });
});

describe("code syncing", () => {
    test("fills stale fences, leaves everything else alone and is then up to date", () => {
        const page = `# One\n\n\`\`\`md\n<!-- code: none.ts -->\n\`\`\`\n\n<!-- code: ${SCRIPT}#STEP -->\n\`\`\`ts\nold\n\nolder\n\`\`\`\n\nEnd.\n`;
        withDocs({"docs/start/one.md": page}, ({docsFolder}) => {
            expect(stalePages(docsFolder)).toEqual([{file: "start/one.md", codeFiles: [SCRIPT]}]);
            expect(syncPages(docsFolder)).toEqual(["start/one.md"]);
            expect(readFileSync(join(docsFolder, "start", "one.md"), "utf8")).toBe(page.replace("old\n\nolder", "const STEP = 2;"));
            expect(stalePages(docsFolder)).toEqual([]);
        });
    });

    test("code that holds a fence gets a longer one, and a marker apart from its fence is refused", () => {
        withDocs({"docs/examples/text.md": "```\na\n```\n"}, ({docsFolder}) => {
            expect(withMarkedCode(docsFolder, "<!-- code: examples/text.md -->\n```md\n```")).toBe("<!-- code: examples/text.md -->\n````md\n```\na\n```\n````");
            expect(() => withMarkedCode(docsFolder, `<!-- code: ${SCRIPT}#STEP -->\n\n\`\`\`ts\n\`\`\``)).toThrow("is not alone on the line directly above a code fence");
        });
    });

    test("the documentation's own code fences are up to date", () => {
        expect(stalePages()).toEqual([]);
    });
});
