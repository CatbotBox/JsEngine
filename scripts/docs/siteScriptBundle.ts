import {readFileSync} from "fs";
import {join} from "path";
import * as ts from "typescript";

const SITE_FOLDER = join(__dirname, "site");
const MODULES_IN_ORDER: readonly string[] = ["../../../docs/scripts/text/pageSearch", "./siteScript"];

function moduleCode(name: string): string {
    const {outputText} = ts.transpileModule(readFileSync(join(SITE_FOLDER, `${name}.ts`), "utf8"), {
        compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, removeComments: true},
    });
    return `(function (exports, require) {\n${outputText}})(modules[${JSON.stringify(name)}] = {}, name => modules[name]);\n`;
}

export function siteScript(): string {
    return `(function () {\nconst modules = {};\n${MODULES_IN_ORDER.map(moduleCode).join("")}})();\n`;
}

export function siteStyle(): string {
    return readFileSync(join(SITE_FOLDER, "site.css"), "utf8");
}
