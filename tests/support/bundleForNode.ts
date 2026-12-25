import {readFileSync} from "fs";
import {dirname} from "path";

const FIRST_ARGUMENT = 2;
const PROJECT_TYPESCRIPT = /^(?!.*[\\/]node_modules[\\/]).*\.ts$/;

const EXECUTABLE_LINE = /^#!.*/;
const TOP_LEVEL_CLASS = /^(?:export )?(?:default )?(?:abstract )?class (\w+)/gm;

function folderOf(path: string): string {
    return `const __dirname = ${JSON.stringify(dirname(path))}, __filename = ${JSON.stringify(path)};`;
}

function classNamesOf(source: string): string {
    return Array.from(source.matchAll(TOP_LEVEL_CLASS), ([, name]) => `typeof ${name} === "function" && Object.defineProperty(${name}, "name", {value: "${name}", configurable: true});`).join(" ");
}

function moduleAsIfUnbundled(path: string): string {
    const source = readFileSync(path, "utf8").replace(EXECUTABLE_LINE, "");
    return `${folderOf(path)} ${source}\n${classNamesOf(source)}`;
}

const [entry, folder] = process.argv.slice(FIRST_ARGUMENT);
void Bun.build({
    entrypoints: [entry],
    outdir: folder,
    target: "node",
    format: "cjs",
    sourcemap: "linked",
    plugins: [{
        name: "each module keeps its folder and class names",
        setup: build => void build.onLoad({filter: PROJECT_TYPESCRIPT}, ({path}) => ({loader: "ts", contents: moduleAsIfUnbundled(path)})),
    }],
});
