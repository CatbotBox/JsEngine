import {describe, expect, test} from "../../engine/testing/harness";
import type {ProjectEntry} from "./projectFileSystem";
import {changedPathsBetween} from "./projectListingChanges";

const SCENES: ProjectEntry = {path: "scenes", kind: "directory", size: 0, mtimeMs: 1};
const MAIN: ProjectEntry = {path: "scenes/main.scene.json", kind: "file", size: 10, mtimeMs: 1};
const OTHER: ProjectEntry = {path: "scenes/other.scene.json", kind: "file", size: 10, mtimeMs: 1};

describe("what changed between two listings of a project", () => {
    test("names new, removed, resized and rewritten files, and folders only when they come or go", () => {
        expect(changedPathsBetween([SCENES, MAIN], [{...SCENES, mtimeMs: 2}, MAIN])).toEqual([]);
        expect(changedPathsBetween([SCENES, MAIN], [SCENES, {...MAIN, mtimeMs: 2}])).toEqual([MAIN.path]);
        expect(changedPathsBetween([SCENES, MAIN], [SCENES, {...MAIN, size: 11}])).toEqual([MAIN.path]);
        expect(changedPathsBetween([SCENES, OTHER], [MAIN])).toEqual([SCENES.path, MAIN.path, OTHER.path]);
    });
});
