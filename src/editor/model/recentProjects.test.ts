import {describe, expect, test} from "../../engine/testing/harness";
import {endOfPath, forgetRecentProject, MAX_RECENT_PROJECTS, readRecentProjects, RECENT_PROJECTS_KEY, rememberRecentProject} from "./recentProjects";
import type {KeyValueStorage} from "./recentProjects";

class MemoryStorage implements KeyValueStorage {
    public readonly values = new Map<string, string>();

    public getItem(key: string): string | null {
        return this.values.get(key) ?? null;
    }

    public setItem(key: string, value: string): void {
        this.values.set(key, value);
    }
}

describe("recent projects", () => {
    test("remembering puts the project first, without duplicates, capped", () => {
        const storage = new MemoryStorage();
        for (let index = 0; index < MAX_RECENT_PROJECTS + 2; index++) rememberRecentProject(storage, `/p${index}`, `P${index}`, index);
        rememberRecentProject(storage, "/p5", "Renamed", 100);
        const projects = readRecentProjects(storage);
        expect(projects.length).toBe(MAX_RECENT_PROJECTS);
        expect(projects[0]).toEqual({path: "/p5", name: "Renamed", openedAtMs: 100});
        expect(projects.filter(project => project.path === "/p5").length).toBe(1);
        expect(forgetRecentProject(storage, "/p5").some(project => project.path === "/p5")).toBe(false);
    });

    test("broken or missing storage reads as no projects and writes are ignored", () => {
        const broken = new MemoryStorage();
        broken.setItem(RECENT_PROJECTS_KEY, "{not json");
        expect(readRecentProjects(broken)).toEqual([]);
        broken.setItem(RECENT_PROJECTS_KEY, JSON.stringify([{path: "/ok", name: "Ok", openedAtMs: 1}, {path: 3}]));
        expect(readRecentProjects(broken)).toEqual([{path: "/ok", name: "Ok", openedAtMs: 1}]);
        expect(readRecentProjects(undefined)).toEqual([]);
        const throwing: KeyValueStorage = {
            getItem: () => {
                throw new Error("denied");
            },
            setItem: () => {
                throw new Error("denied");
            },
        };
        expect(rememberRecentProject(throwing, "/a", "A", 1)).toEqual([{path: "/a", name: "A", openedAtMs: 1}]);
    });

    test("a long path keeps its end, which tells projects of one name apart", () => {
        expect([endOfPath("/games/maze", 11), endOfPath("/home/me/games/maze", 11)]).toEqual(["/games/maze", "…games/maze"]);
    });
});
