import {tmpdir} from "os";
import {join} from "path";
import {expect, test} from "../engine/testing/harness";
import {userStateFolder} from "./userStateFolder";

const NAME = "jsengine-things";
const TEMPORARY_FOLDER = join(tmpdir(), "temporary");
const RUNTIME_FOLDER = join(tmpdir(), "runtime");
const USER_ID = 1000;

test("a state folder is per user under XDG_RUNTIME_DIR when it is absolute, else under the temp folder", () => {
    const folderWith = (runtimeFolderOrNone: string | undefined, userIdOrNone: number | undefined): string =>
        userStateFolder(NAME, {environment: {XDG_RUNTIME_DIR: runtimeFolderOrNone}, temporaryFolder: TEMPORARY_FOLDER, userIdOrNone});
    expect(folderWith(RUNTIME_FOLDER, USER_ID)).toBe(join(RUNTIME_FOLDER, `${NAME}-${USER_ID}`));
    expect(folderWith("relative", USER_ID)).toBe(join(TEMPORARY_FOLDER, `${NAME}-${USER_ID}`));
    expect(folderWith(undefined, undefined)).toBe(join(TEMPORARY_FOLDER, NAME));
});
