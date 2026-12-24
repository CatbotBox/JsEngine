import {describe, expect, test} from "../../engine/testing/harness";
import {isInGitFolder} from "./projectPaths";

const GITS_OWN: readonly string[] = [
    ".git", ".git/config", ".GIT/config", ".Git/hooks/pre-commit", "library/.git", "library/.git/config", "library\\.git\\config",
    ".git ", ".git./config", ".git . /config", ".git::$INDEX_ALLOCATION/config", ".git :x", "git~1/config", "GIT~1",
];
const PROJECTS_OWN: readonly string[] = ["", "a.ts", ".gitignore", ".gitattributes", ".gitmodules", ".github/workflows/a.yml", "git/config", "my.git/config", "git~1.png", ".git-notes/a.md"];

describe("git's own folder", () => {
    test("is known in every spelling that some file system takes for it", () => {
        expect(GITS_OWN.filter(path => !isInGitFolder(path))).toEqual([]);
    });

    test("is no file or folder that only has a similar name", () => {
        expect(PROJECTS_OWN.filter(isInGitFolder)).toEqual([]);
    });
});
