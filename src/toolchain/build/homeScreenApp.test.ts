import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {isWebInstallable} from "../../engine/project/projectTargets";
import {readProjectManifest} from "../project";
import {editorAppFolder} from "../projectSites";
import {REPO_ROOT} from "../repoPaths";
import {homeScreenManifest} from "./homeScreenApp";

const ORIGIN = "https://games.test";

describe("home screen manifest", () => {
    test("opens the project's own folder full screen in landscape, under the project's name", () => {
        expect(homeScreenManifest({name: "Rock & \"Roll\"", slug: "rock", orientation: "landscape"})).toEqual({
            name: "Rock & \"Roll\"",
            short_name: "Rock & \"Roll\"",
            id: "rock/",
            start_url: "./",
            scope: "./",
            display: "fullscreen",
            orientation: "landscape",
            background_color: "#05070b",
            theme_color: "#05070b",
            icons: [
                {src: "app-icons/any-192.png", sizes: "192x192", type: "image/png", purpose: "any"},
                {src: "app-icons/any-512.png", sizes: "512x512", type: "image/png", purpose: "any"},
                {src: "app-icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable"},
            ],
        });
    });

    test("two projects of one site are two apps, since browsers resolve an id against the origin", () => {
        expect(["portrait", "any", undefined].map(orientation => homeScreenManifest({name: "n", slug: "s", orientation: orientation as "portrait" | "any" | undefined}).orientation)).toEqual(["portrait", undefined, undefined]);
        const ids = ["tanks", "swarm"].map(slug => new URL(homeScreenManifest({name: slug, slug}).id, ORIGIN).href);
        expect(ids).toEqual([`${ORIGIN}/tanks/`, `${ORIGIN}/swarm/`]);
    });

    test("the editor and the documentation are not installable, and a game is", () => {
        const folders = [editorAppFolder(), join(REPO_ROOT, "docs"), join(REPO_ROOT, "demo", "tanks")];
        expect(folders.map(folder => isWebInstallable(readProjectManifest(folder).targets))).toEqual([false, false, true]);
    });
});
