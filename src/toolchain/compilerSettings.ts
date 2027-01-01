import {join} from "path";
import {SOURCE_ROOT} from "./repoPaths";

export const PROJECT_COMPILER_SETTINGS = {
    target: "ES2023",
    module: "Preserve",
    moduleResolution: "Bundler",
    strict: true,
    esModuleInterop: true,
    resolveJsonModule: true,
    skipLibCheck: true,
    noEmit: true,
} as const;

export const FEATURE_CONSTANTS_DECLARATION = join(SOURCE_ROOT, "engine", "platform", "features.d.ts");
