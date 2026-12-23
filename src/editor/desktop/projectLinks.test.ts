import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import {isLinkedToCheckout} from "./projectLinks";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const ENGINE_PACKAGE = "@jsengine/engine";
const HOSTS_PACKAGE = "@jsengine/hosts";
const ENGINE_WORKSPACE = "src/engine";
const HOSTS_WORKSPACE = "src/hosts";
const DIRECTORY_LINK_TYPE = "junction";

let scratch = "";

function writeJson(file: string, value: unknown): void {
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, JSON.stringify(value));
}

function makeCheckout(name: string): string {
    const root = path.join(scratch, name);
    writeJson(path.join(root, "package.json"), {name: "jsengine", workspaces: [ENGINE_WORKSPACE, HOSTS_WORKSPACE]});
    writeJson(path.join(root, ENGINE_WORKSPACE, "package.json"), {name: ENGINE_PACKAGE});
    writeJson(path.join(root, HOSTS_WORKSPACE, "package.json"), {name: HOSTS_PACKAGE});
    return root;
}

function makeProject(name: string): string {
    const folder = path.join(scratch, name);
    fs.mkdirSync(folder, {recursive: true});
    return folder;
}

function linkPackage(folder: string, packageName: string, target: string): void {
    const link = path.join(folder, "node_modules", ...packageName.split("/"));
    fs.mkdirSync(path.dirname(link), {recursive: true});
    fs.symlinkSync(target, link, DIRECTORY_LINK_TYPE);
}

function linkEngine(folder: string, checkout: string): void {
    linkPackage(folder, ENGINE_PACKAGE, path.join(checkout, ENGINE_WORKSPACE));
    linkPackage(folder, HOSTS_PACKAGE, path.join(checkout, HOSTS_WORKSPACE));
}

beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-links-"));
});

afterEach(() => {
    fs.rmSync(scratch, {recursive: true, force: true});
});

describe("project links", () => {
    test("a project is linked to the checkout its node_modules link every engine workspace of, and to no other", async () => {
        const checkout = makeCheckout("checkout"), other = makeCheckout("other"), project = makeProject("game"), incomplete = makeProject("incomplete");
        linkEngine(project, checkout);
        linkPackage(incomplete, ENGINE_PACKAGE, path.join(checkout, ENGINE_WORKSPACE));
        expect([await isLinkedToCheckout(project, checkout), await isLinkedToCheckout(project, other)]).toEqual([true, false]);
        expect([await isLinkedToCheckout(incomplete, checkout), await isLinkedToCheckout(makeProject("bare"), checkout)]).toEqual([false, false]);
    });

    test("packages resolve through an enclosing folder's node_modules, as for the projects inside the checkout, but a nearer stale link hides them", async () => {
        const checkout = makeCheckout("checkout"), nested = makeProject("checkout/demo/game");
        linkEngine(checkout, checkout);
        expect(await isLinkedToCheckout(nested, checkout)).toBe(true);
        linkPackage(nested, ENGINE_PACKAGE, path.join(makeCheckout("other"), ENGINE_WORKSPACE));
        expect(await isLinkedToCheckout(nested, checkout)).toBe(false);
    });
});
