import {readFileSync} from "fs";
import {join} from "path";
import {parseMarkdown} from "../../src/engine/markdown";
import {describe, expect, test} from "../../src/engine/testing/harness";
import {codeMarkerOf} from "../../docs/scripts/text/codeMarker";
import {markedCode, markerProblems} from "./pageMarkers";
import {stalePages, syncPages, withMarkedCode} from "./syncCode";
import {COUNTER_SCRIPT, withDocs} from "./testing/docsFixture";
import type {FixtureFiles} from "./testing/docsFixture";
import {CLIP_FILE, LAMP_CODE, LAMP_IN_SCENE, SHAPES, shapesCode, SHAPES_FILES, SHAPES_WORLD, SPIN_CODE, SPIN_IN_FILE} from "./testing/shapesProject";

const SCRIPT = "examples/counter/scripts/counter.ts";
const SCENE = "examples/counter/scenes/main.scene.json";
const BODIES = "examples/bodies";
const BODY_CODE = `${BODIES}/scenes/fall.scene.json#/entities/0/components`;
const BODIES_WORLD = `<!-- example: ${BODIES}#fall -->\n![A](a.png)`;
const BODY_COMPONENTS = {LocalPosition: {xyz: [1, 2, 3]}, PhysicsBody: {friction: 0.25, motionType: "Kinematic"}, Velocity: {}};
const BODIES_PROJECT: FixtureFiles = {
    [`docs/${BODIES}/jsengine.project.json`]: JSON.stringify({startScene: "scenes/fall.scene.json", resources: [{type: "InputMap", path: "assets/input.asset.json"}, {type: "PhysicsSettings", path: "assets/physics.asset.json"}]}),
    [`docs/${BODIES}/assets/input.asset.json`]: JSON.stringify({fields: {actions: [{name: "throwBall"}]}}),
    [`docs/${BODIES}/assets/physics.asset.json`]: JSON.stringify({fields: {gravityUnitsPerSecondSquared: [0, -9.81, 0]}}),
    [`docs/${BODIES}/prefabs/ball.prefab.json`]: JSON.stringify({entities: [{components: {PhysicsBody: {mass: 4}}}]}),
    [`docs/${BODIES}/scripts/thrower.ts`]: "const START_SPEED = 26;\nexport class Thrower extends Component {\n    public speed = START_SPEED;\n    public ball = undefined;\n}\n",
    [`docs/${BODIES}/scenes/fall.scene.json`]: JSON.stringify({entities: [{components: BODY_COMPONENTS}, {components: {Thrower: {ball: {path: "prefabs/ball.prefab.json"}}}}]}),
};

function codeOf(marker: string): string {
    let code = "";
    withDocs({}, ({docsFolder}) => {
        code = markedCode(docsFolder, codeMarkerOf(`code: ${marker}`)!);
    });
    return code;
}

function problemsOf(page: string, files: FixtureFiles = {}): readonly string[] {
    let problems: readonly string[] = [];
    withDocs(files, ({docsFolder}) => {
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
    test("the project and an image without a link must be there, and a marker names no values", () => {
        expect(problemsOf("<!-- example: examples/counter -->\n![A](a.png)")).toEqual([]);
        expect(problemsOf("<!-- example: examples/counter Counter.count -->\n![A](a.png)")).toEqual(["\"Counter.count\" in the example marker of examples/counter is neither a shape nor a drawing"]);
        expect(problemsOf("<!-- example: examples/counter -->\n![A](a.png)\n\n1<!-- live: Counter.fixed --> 1<!-- live: Counter._hidden --> 1<!-- live: Other.count -->")).toEqual([
            "the example examples/counter has no field Counter.fixed that can be changed",
            "the example examples/counter has no field Counter._hidden that can be changed",
            "the example examples/counter has no field Other.count that can be changed",
        ]);
        expect(problemsOf("<!-- example: examples/none -->\n![A](a.png)")).toEqual(["the example examples/none has no jsengine.project.json"]);
        expect(problemsOf("<!-- example: examples/counter -->\n[![A](a.png)](b.md)")).toEqual(["the example marker of examples/counter is not directly before an image without a link"]);
    });
});

describe("keys of a code marker", () => {
    test("pick keys of a JSON object in their order", () => {
        withDocs(BODIES_PROJECT, ({docsFolder}) => {
            const shown = (marker: string) => markedCode(docsFolder, codeMarkerOf(`code: ${marker}`)!);
            expect(shown(`${BODY_CODE} keys: Velocity LocalPosition`)).toBe("{\n  \"Velocity\": {},\n  \"LocalPosition\": {\n    \"xyz\": [1, 2, 3]\n  }\n}");
            expect(() => shown(`${BODY_CODE} keys: Velocity Missing`)).toThrow("has no key \"Missing\"");
            expect(() => shown(`${BODIES}/scenes/fall.scene.json#/entities keys: Velocity`)).toThrow("is not a JSON object");
            expect(() => shown(`${BODIES}/scripts/thrower.ts keys: Velocity`)).toThrow("only .json files have them");
        });
    });
});

describe("live things", () => {
    const problems = (page: string) => problemsOf(page, BODIES_PROJECT);

    test("a scene, an action, a field and a value that are there are fine", () => {
        expect(problems([
            BODIES_WORLD,
            `<!-- code: ${BODY_CODE} keys: PhysicsBody live: PhysicsBody.friction PhysicsBody.motionType -->\n\`\`\`json\n\`\`\``,
            "0.25<!-- live: PhysicsBody.friction --> or **throw**<!-- press: throwBall --> at `-9.81`<!-- live: PhysicsSettings.gravityUnitsPerSecondSquared.1 --> and 26.0<!-- live: Thrower.speed -->",
            "- 4<!-- live: PhysicsBody.mass -->, 2<!-- live: LocalPosition.xyz.1 --> and `1`<!-- live: PhysicsBody.gravityFactor -->",
        ].join("\n\n"))).toEqual([]);
    });

    test("what is missing is named", () => {
        expect(problems(`<!-- example: ${BODIES}#none -->\n![A](a.png)`)).toEqual(["the example examples/bodies has no scene none"]);
        expect(problems(`${BODIES_WORLD}\n\n**throw**<!-- press: jump --> 1<!-- live: PhysicsBody.weight --> 1<!-- live: PhysicsSettings.gravityUnitsPerSecondSquared.7 -->`)).toEqual([
            "the example examples/bodies has no action jump",
            "the example examples/bodies has no field PhysicsBody.weight that can be changed",
            "the example examples/bodies has no field PhysicsSettings.gravityUnitsPerSecondSquared.7 that can be changed",
        ]);
        expect(problems(`${BODIES_WORLD}\n\n<!-- code: ${BODY_CODE} live: PhysicsBody.mass -->\n\`\`\`json\n\`\`\``)).toEqual([`the code of ${BODIES}/scenes/fall.scene.json shows no value for PhysicsBody.mass`]);
    });

    test("a value in a sentence is the one of the example", () => {
        expect(problems(`${BODIES_WORLD}\n\nAt 0.6<!-- live: PhysicsBody.friction -->`)).toEqual(["the page says PhysicsBody.friction is 0.6, but in the example it is 0.25"]);
    });

    test("a live thing stands after a number or bold words, in a section with an example", () => {
        expect(problems(`${BODIES_WORLD}\n\nwords<!-- live: PhysicsBody.friction --> words<!-- press: throwBall -->`)).toEqual([
            "nothing that can be changed or pressed stands directly before the comment \"live: PhysicsBody.friction\"",
            "nothing that can be changed or pressed stands directly before the comment \"press: throwBall\"",
        ]);
        expect(problems(`${BODIES_WORLD}\n\n## Next\n\n0.25<!-- live: PhysicsBody.friction -->`)).toEqual(["\"live: PhysicsBody.friction\" has no example in its section"]);
        expect(problems(`## Next\n\n0.25<!-- live: PhysicsBody.friction -->\n\n### Deeper\n\n${BODIES_WORLD}`)).toEqual([]);
        expect(problems(`${BODIES_WORLD}\n\n<!-- press: throwBall -->`)).toEqual(["the comment \"press: throwBall\" stands outside a sentence"]);
    });
});

describe("colours and clips", () => {
    const problems = (page: string) => problemsOf(page, SHAPES_FILES), tint = shapesCode("Sprite.tint", LAMP_IN_SCENE, LAMP_CODE);
    const clip = (live: string, part = SPIN_IN_FILE) => `${SHAPES_WORLD}\n\n${shapesCode(live, part, SPIN_CODE)}`;

    test("a colour in a sentence is the one of the example, in any case", () => {
        expect(problems(`${SHAPES_WORLD}\n\n${tint}\n\n\`#FF8800\`<!-- live: Sprite.tint --> on \`#000000\`<!-- live: Camera.background -->`)).toEqual(["the example examples/shapes has no field Camera.background that can be changed"]);
        expect(problems(`${SHAPES_WORLD}\n\n${tint}\n\n\`#ff8801\`<!-- live: Sprite.tint -->`)).toEqual(["the page says Sprite.tint is #ff8801, but in the example it is #ff8800"]);
    });

    test("a clip's timing and loop come from the clip shown in the section", () => {
        expect(problems(`${clip("SpriteAnimationClip.frameMs>=1 SpriteAnimationClip.loop")}\n\n\`100\`<!-- live: SpriteAnimationClip.frameMs>=1 -->, \`Once\`<!-- live: SpriteAnimationClip.loop -->`)).toEqual([]);
        expect(problems(`${clip("SpriteAnimationClip.frameMs>=1")}\n\n\`90\`<!-- live: SpriteAnimationClip.frameMs>=1 -->`)).toEqual(["the page says SpriteAnimationClip.frameMs is 90, but in the example it is 100"]);
        expect(problems(clip("SpriteAnimationClip.frameMs"))).toEqual(["SpriteAnimationClip.frameMs must stay above 0; write SpriteAnimationClip.frameMs>=1"]);
        expect(problems(clip("SpriteAnimationClip.name"))).toEqual(["a clip has no value SpriteAnimationClip.name that can be changed"]);
        const missing = `SpriteAnimationClip.loop needs code in its section that shows a clip of a .spriteanim.json file with its name`;
        expect(problems(clip("SpriteAnimationClip.loop", `${SPIN_IN_FILE} keys: loop`))).toEqual([missing]);
        expect(problems(`${SHAPES_WORLD}\n\n\`Once\`<!-- live: SpriteAnimationClip.loop -->`)).toEqual([missing]);
        expect(problems(`<!-- example: examples/counter -->\n![A](a.png)\n\n${shapesCode("SpriteAnimationClip.loop", SPIN_IN_FILE, SPIN_CODE)}`)).toEqual([`${SHAPES}/${CLIP_FILE} is not a file of the example examples/counter`]);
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
