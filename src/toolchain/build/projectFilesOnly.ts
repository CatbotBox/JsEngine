import type {BunPlugin} from "bun";
import {ProjectReach} from "../projectReach";

const EVERY_FILE = {filter: /.*/, namespace: "file"};

export function projectFilesOnly(projectFolder: string): BunPlugin {
    const reach = new ProjectReach(projectFolder);
    return {
        name: "jsengine-project-files-only",
        setup(build) {
            build.onLoad(EVERY_FILE, ({path}) => {
                if (!reach.holds(path)) throw new Error(reach.refusalOf(path));
                return undefined;
            });
        },
    };
}
