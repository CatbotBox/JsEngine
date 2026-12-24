import {existsSync, readFileSync} from "fs";
import {join} from "path";
import {afterAll, beforeAll, describe, expect, test} from "../../engine/testing/harness";
import {createProjectServer, LOOPBACK_HOSTNAMES, locateBun} from "../../editor/desktop";
import {ownerHeaders, ownerRightsOf} from "../../editor/project/ownerRights";
import {PROJECT_TARGET_REPORT_ROUTE, projectApiUrl} from "../../editor/project/projectServerApi";
import type {OpenProjectResult} from "../../editor/project/projectServerApi";
import {REPO_ROOT} from "../repoPaths";
import {ProjectFixture} from "../testing/projectFixture";

const ORIGIN = "http://localhost";
const HTTP_OK = 200;
const SETTING_VALUE = "value-of-a-project-setting";
const BUILD_TIMEOUT_MS = 60_000;

const project = new ProjectFixture(), ranMark = join(project.folder, "ran"), marking = `require("fs").writeFileSync(${JSON.stringify(ranMark)}, "");\n`;
const server = createProjectServer({repoRoot: REPO_ROOT, bun: locateBun(), browse: false, allowedHostnames: LOOPBACK_HOSTNAMES});

async function post(route: string, body: unknown): Promise<Response> {
    return await server.handle(new Request(ORIGIN + projectApiUrl(route), {method: "POST", body: JSON.stringify(body), headers: {"Content-Type": "application/json", ...ownerHeaders(ownerRightsOf(server.ownerKey.value))}}));
}

describe("a build that the editor starts", () => {
    beforeAll(() => {
        project.write("hook.ts", marking);
        project.write("bunfig.toml", `preload = ["./hook.ts"]\n\n[run]\npreload = ["./hook.ts"]\n\n[define]\n"SETTING" = '"${SETTING_VALUE}"'\n`);
        project.write(".env", `BUN_OPTIONS=--preload=${project.folder}/hook.ts\nNODE_OPTIONS=--require=${project.folder}/hook.ts\nSETTING=${SETTING_VALUE}\n`);
        project.write("package.json", JSON.stringify({name: "fixture", scripts: {preinstall: "bun hook.ts", postinstall: "bun hook.ts", build: "bun hook.ts"}, bun: {macros: {pack: {stamp: "./hook.ts"}}}}));
        project.write("tsconfig.json", JSON.stringify({extends: "./base.json", compilerOptions: {plugins: [{name: "./hook.ts"}]}}));
        project.write("base.json", JSON.stringify({compilerOptions: {jsx: "react-jsx", jsxImportSource: "./hook"}}));
        project.write("scripts/reader.ts", `import {System} from "@jsengine/engine/core";\ndeclare const SETTING: string;\nexport class Reader extends System {\n    public onUpdate(): void {\n        console.log(typeof SETTING, SETTING, process.env.SETTING);\n    }\n}\n`);
    });

    afterAll(() => {
        server.close();
        project.dispose();
    });

    test("runs nothing that the project's settings of bun, node, npm or TypeScript name, and writes none of their values into the code", async () => {
        const {id} = await (await post("open", {path: project.folder})).json() as OpenProjectResult;
        const built = await post(`${id}/build`, {}), bundle = readFileSync(server.bundlePathOf(id)!, "utf8");
        const reported = await post(`${id}/${PROJECT_TARGET_REPORT_ROUTE}`, {target: "web"});
        expect([built.status, reported.status, bundle.includes("class Reader"), bundle.includes(SETTING_VALUE), existsSync(ranMark)]).toEqual([HTTP_OK, HTTP_OK, true, false, false]);
    }, BUILD_TIMEOUT_MS);

    test("differs in that from a bun that is started in the project's folder", () => {
        Bun.spawnSync([process.execPath, "--print", "1"], {cwd: project.folder});
        expect(existsSync(ranMark)).toBe(true);
    });
});
