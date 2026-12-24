import {spawnSync} from "child_process";
import {cpSync, rmSync} from "fs";
import {extname, join, resolve} from "path";
import {buildDocsSite, DEFAULT_INTERACTIVE_FOLDER_NAME, DEFAULT_OUTPUT_FOLDER, printSizes} from "./buildSite";

const REPOSITORY = resolve(__dirname, "..", "..");
const READER_BUILD = ["src/toolchain/cli.ts", "build", "--target", "web", "--project", "docs", "--prod"];
const BUILT_READER = join(REPOSITORY, "dist", "web-prod", "docs");
const SOURCE_MAP_EXTENSION = ".map";

function buildReader(outputFolder: string): void {
    const {status} = spawnSync(process.execPath, READER_BUILD, {cwd: REPOSITORY, stdio: "inherit"});
    if (status !== 0) throw new Error("the interactive version could not be built");
    const folder = join(outputFolder, DEFAULT_INTERACTIVE_FOLDER_NAME);
    rmSync(folder, {recursive: true, force: true});
    cpSync(BUILT_READER, folder, {recursive: true, filter: path => extname(path) !== SOURCE_MAP_EXTENSION});
}

const site = buildDocsSite({outputFolder: DEFAULT_OUTPUT_FOLDER});
printSizes(site);
buildReader(site.outputFolder);
console.log(`the documentation is in ${site.outputFolder}; its interactive version is in ${DEFAULT_INTERACTIVE_FOLDER_NAME}/`);
