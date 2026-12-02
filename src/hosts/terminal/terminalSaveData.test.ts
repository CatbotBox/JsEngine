import {describe, expect, test} from "../../engine/testing/harness";
import {terminalSaveDataDirectory, userDataDirectoryOf} from "./terminalSaveData";

const WINDOWS_HOME = "C:/Users/ace";
const UNIX_HOME = "/home/ace";
const MAC_HOME = "/Users/ace";
const NO_VARIABLES = {};

describe("terminal save data folders", () => {
    test("Windows uses APPDATA, else the roaming folder under the home directory", () => {
        expect(userDataDirectoryOf({APPDATA: "D:\\Profiles\\ace\\Roaming"}, "win32", WINDOWS_HOME)).toBe("D:\\Profiles\\ace\\Roaming");
        expect(userDataDirectoryOf(NO_VARIABLES, "win32", WINDOWS_HOME)).toBe("C:/Users/ace/AppData/Roaming");
    });

    test("Linux and other unixes use an absolute XDG_DATA_HOME, else ~/.local/share", () => {
        expect(userDataDirectoryOf({XDG_DATA_HOME: "/data/ace"}, "linux", UNIX_HOME)).toBe("/data/ace");
        expect(userDataDirectoryOf({XDG_DATA_HOME: "relative/data"}, "linux", UNIX_HOME)).toBe("/home/ace/.local/share");
        expect(userDataDirectoryOf({XDG_DATA_HOME: ""}, "freebsd", UNIX_HOME)).toBe("/home/ace/.local/share");
    });

    test("macOS uses Application Support", () => {
        expect(userDataDirectoryOf({XDG_DATA_HOME: "/ignored"}, "darwin", MAC_HOME)).toBe("/Users/ace/Library/Application Support");
    });

    test("each game saves in a save folder inside a folder named after it", () => {
        expect(terminalSaveDataDirectory("Swarm", "/home/ace/.local/share")).toBe("/home/ace/.local/share/Swarm/save");
        expect(terminalSaveDataDirectory("Swarm: Reloaded", "C:/Users/ace/AppData/Roaming")).toBe("C:/Users/ace/AppData/Roaming/Swarm- Reloaded/save");
    });
});
