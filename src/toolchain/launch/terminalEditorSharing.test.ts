import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {SharedBuilds} from "../../editor/desktop";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {launchParametersFromArguments} from "../../hosts/terminal/launchParameters";
import {terminalEditorCommand} from "./terminalEditorLaunch";
import {terminalSharingArguments, terminalSharingOf} from "./terminalEditorSharing";
import type {TerminalEditorSharing} from "./terminalEditorSharing";

const PROJECT = "demo/2d";
const SHARED_PORT = 8090;
const EDITOR_SITE = "app";
const EDITOR_SITE_PAGE = `${EDITOR_SITE}/?backend=gpu&pixelScale=2`;
const SHARED: TerminalEditorSharing = {host: "0.0.0.0", port: SHARED_PORT, builds: SharedBuilds.Allowed, pagePathOrNone: EDITOR_SITE_PAGE, tlsOrNone: {certificatePath: "/keys/share.cert.pem", privateKeyPath: "/keys/share.key.pem"}};

let webDist = "";

function sharingAfterLaunch(sharing: TerminalEditorSharing): unknown {
    return terminalSharingOf(launchParametersFromArguments(terminalEditorCommand(PROJECT, undefined, terminalSharingArguments(sharing))), webDist);
}

beforeEach(() => {
    webDist = mkdtempSync(join(tmpdir(), "jsengine-terminal-sharing-"));
});

afterEach(() => rmSync(webDist, {recursive: true, force: true}));

describe("sharing from the terminal editor", () => {
    test("the share reaches the terminal editor whole, with the web editor's page for its guests", () => {
        mkdirSync(join(webDist, EDITOR_SITE));
        writeFileSync(join(webDist, EDITOR_SITE, "index.html"), "<!doctype html>");
        expect(sharingAfterLaunch(SHARED)).toEqual({...SHARED, projectFolder: PROJECT});
    });

    test("guests get no page while the web editor is not built", () => {
        const {pagePathOrNone: _unbuilt, ...withoutPage} = SHARED;
        expect(sharingAfterLaunch(SHARED)).toEqual({...withoutPage, projectFolder: PROJECT});
    });

    test("without a share port nothing is shared", () => {
        expect(terminalSharingOf(launchParametersFromArguments(terminalEditorCommand(PROJECT)), webDist)).toBeUndefined();
    });
});
