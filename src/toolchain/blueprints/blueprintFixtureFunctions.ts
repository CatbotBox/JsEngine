import type {BlueprintCatalogFunction} from "./blueprintCatalog";
import {projectFunctionKey} from "./projectFunctions";

const SCORING_FILE = "scripts/scoring";
const GLIDE_LOG_FILE = "scripts/glideLog";
const MODULE_PREFIX = "../";

function scriptFunction(callable: Omit<BlueprintCatalogFunction, "key" | "file" | "source">, file: string = SCORING_FILE): BlueprintCatalogFunction {
    return {key: projectFunctionKey(file, callable.name), file, source: {module: `${MODULE_PREFIX}${file}`, name: callable.name}, ...callable};
}

export const FIXTURE_FUNCTIONS: readonly BlueprintCatalogFunction[] = [
    scriptFunction({name: "scaledPoints", takesWorld: false, parameters: [{name: "points", type: "number", optional: false}, {name: "factor", type: "number", optional: true}], result: "number"}),
    scriptFunction({
        name: "awardBonus",
        takesWorld: true,
        parameters: [{name: "target", type: "entity", optional: false}, {name: "streak", type: "number", optional: true}, {name: "doubled", type: "boolean", optional: true}],
        result: "number",
    }),
    scriptFunction({name: "announce", takesWorld: false, parameters: [{name: "message", type: "string", optional: false}], result: undefined}),
    scriptFunction({name: "recordGlide", takesWorld: true, parameters: [{name: "roll", type: "number", optional: false}, {name: "die", type: "integer", optional: false}], result: undefined}, GLIDE_LOG_FILE),
];
