import {existsSync, readdirSync, readFileSync} from "fs";
import {join} from "path";
import {projectPageHtml} from "../build/projectPage";
import {PROJECT_WEB_PAGE_FILE} from "../projectLayout";
import {REPO_ROOT} from "../repoPaths";

const DEMO = join(REPO_ROOT, "demo");

export interface ShippedPage {
    readonly name: string;
    readonly html: string;
}

export function shippedPages(): ShippedPage[] {
    const generated = projectPageHtml({title: "Rock", defaultBackend: "gpu", start: "click", script: "rock.js", stylesheet: "demo.css", isolationScript: "coi-serviceworker.js", favicon: "favicon.ico"});
    const handWritten = readdirSync(DEMO).map(name => ({name, file: join(DEMO, name, PROJECT_WEB_PAGE_FILE)})).filter(({file}) => existsSync(file));
    return [{name: "generated", html: generated}, ...handWritten.map(({name, file}) => ({name, html: readFileSync(file, "utf8")}))];
}
