import {join} from "path";
import {buildWebSite} from "../../../src/toolchain/build/webBuild";
import {projectSlug} from "../../../src/toolchain/projectLayout";
import {editorAppFolder} from "../../../src/toolchain/projectSites";
import {webDistOf} from "../../../src/toolchain/repoPaths";

const PROD = true;

export async function builtEditorFolder(): Promise<string> {
    await buildWebSite({target: "web", project: editorAppFolder(), prod: PROD, regenerate: false});
    return join(webDistOf(PROD), projectSlug(editorAppFolder()));
}
