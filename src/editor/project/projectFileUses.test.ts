import {describe, expect, test} from "../../engine/testing/harness";
import {filesUnder, fileUsesIn, mayNameProjectFiles} from "./projectFileUses";

const CUBE = "models/cube.obj";
const CAR = "models/car/car.glb";
const FILES = [CUBE, CAR, "models/car.png", "models cube.obj", "scripts/spawn.ts"];

async function usesOf(path: string, text: string, used: readonly string[] = [CUBE]): Promise<unknown> {
    const {dataFiles, codeLines} = await fileUsesIn([{path, contents: new TextEncoder().encode(text)}], new Set(used));
    return [dataFiles.map(each => each.path), codeLines.map(({line}) => line)];
}

describe("the uses of project files", () => {
    test("a data file uses a file when one of its texts, as a value or a key, is exactly the file's path", async () => {
        const scene = "scenes/main.scene.json";
        expect(await Promise.all([
            usesOf(scene, JSON.stringify({entities: [{Mesh: {path: CUBE}}]})),
            usesOf(scene, JSON.stringify({scales: {[CUBE]: 2}})),
            usesOf(scene, "{\"path\": \"models\\/c\\u0075be.obj\"}"),
        ])).toEqual([[[scene], []], [[scene], []], [[scene], []]]);
        expect(await Promise.all([
            usesOf(scene, JSON.stringify({note: `put ${CUBE} here`, other: `./${CUBE}`, longer: `${CUBE}.png`, quoted: `"${CUBE}"`})),
            usesOf(scene, "{\"broken\": \"\\x\", \"open"),
        ])).toEqual([[[], []], [[], []]]);
    });

    test("scenes, prefabs, data assets, sprite animations, blueprints and the project's own manifest are data files; other JSON is listed by line like code", async () => {
        const json = `{\n"path": "${CUBE}"}`;
        const data = ["a.scene.json", "a.prefab.json", "a.asset.json", "a.spriteanim.json", "a.blueprint.json", "jsengine.project.json"];
        expect(await Promise.all(data.map(path => usesOf(path, json)))).toEqual(data.map(path => [[path], []]));
        expect(await Promise.all(["levels/one.json", "package.json"].map(path => usesOf(path, json)))).toEqual([[[], [2]], [[], [2]]]);
    });

    test("code uses a file on every line that has its path between quotes, also after an apostrophe", async () => {
        const code = [`const CUBE = "${CUBE}";`, "", `it's('${CUBE}')`, `load(\`${CUBE}\`, "x");`, `// ${CUBE}`, `import "./${CUBE}";`, `"models/" + 'cube.obj'`].join("\n");
        expect(await usesOf("scripts/a.ts", code)).toEqual([[], [1, 3, 4]]);
    });

    test("a folder stands for the files in it, and for no path that only starts alike", () => {
        expect([...filesUnder(["models"], FILES)]).toEqual([CUBE, CAR, "models/car.png"]);
        expect([...filesUnder(["models/car", "scripts/spawn.ts"], FILES)]).toEqual([CAR, "scripts/spawn.ts"]);
    });

    test("built files, pictures and the settings files beside images and sounds are not read", () => {
        const paths = ["scripts/a.ts", "a.scene.json", "levels/one.json", "generated/schemas.ts", "dist/a.scene.json", "art/hero.png", "art/hero.png.sprite.json", "sounds/jump.wav.clip.json", "art/generated/a.ts"];
        expect(paths.filter(mayNameProjectFiles)).toEqual(["scripts/a.ts", "a.scene.json", "levels/one.json", "art/generated/a.ts"]);
    });
});
