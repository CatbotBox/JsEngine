import {join} from "path";
import {registerBuiltinImageDecoders} from "../../src/engine/assets/image/builtinDecoders";
import {directoryFileSource} from "../../src/engine/platform/directoryFileSource";
import {DATA_ASSET_FILE_SUFFIX, DataAssets, describeSchemaChange} from "../../src/engine/scene";
import {nodePlatform} from "../../src/hosts/terminal";
import {documentPathsUnder} from "../../src/toolchain/projectDocuments";
import type {GeneratedFilesUse} from "../../src/toolchain/projectData/generatedModules";
import {projectSchemaRegistry} from "../../src/toolchain/projectData/projectRegistry";
import {checkedProjectFolders} from "../../src/toolchain/projectSites";
import {REPO_ROOT, repoRelative} from "../../src/toolchain/repoPaths";
import {expect, finishTest} from "../support/integrationReport";

const BLUEPRINT_PROJECT = join(REPO_ROOT, "tests", "support", "blueprintProject");
const REPORT_CHANGES = {schemaChanges: "report"} as const;
const CHANGE_SEPARATOR = "; ";

function checkDataAssets(folder: string, use: GeneratedFilesUse): void {
    const paths = documentPathsUnder(folder, name => name.endsWith(DATA_ASSET_FILE_SUFFIX));
    if (paths.length === 0) return;
    const {files, inflate} = nodePlatform();
    const assets = new DataAssets(projectSchemaRegistry(folder, use), {files: directoryFileSource(files, folder), inflate}, REPORT_CHANGES);
    for (const path of paths) assets.load(path);
    const changed = assets.schemaChangeReports().map(({path, changes}) => `\n     ${path}: ${changes.map(describeSchemaChange).join(CHANGE_SEPARATOR)}`);
    expect(changed.length === 0, `${repoRelative(folder)}: every data asset is saved with every field its type has (${paths.length} checked)${changed.join("")}`);
}

registerBuiltinImageDecoders();
for (const folder of checkedProjectFolders()) checkDataAssets(folder, "asTheyAre");
checkDataAssets(BLUEPRINT_PROJECT, "regenerate");
finishTest("project data assets");
