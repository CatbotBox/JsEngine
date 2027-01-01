import {MEMORY_PROJECTS_FOLDER} from "./memoryProjectsFolder";

const PLATFORM = "browser";

Object.assign(globalThis, {process: {env: {}, argv: [], versions: {}, platform: PLATFORM, browser: true, cwd: () => MEMORY_PROJECTS_FOLDER}});
