import type {BlueprintCatalogFunction} from "./blueprintCatalog";
import {projectFunctionKey} from "./projectFunctions";

const SCRIPT_FILE = "scripts/scoring";
const SCRIPT_MODULE = "../scripts/scoring";

function scriptFunction(callable: Omit<BlueprintCatalogFunction, "key" | "file" | "source">): BlueprintCatalogFunction {
    return {key: projectFunctionKey(SCRIPT_FILE, callable.name), file: SCRIPT_FILE, source: {module: SCRIPT_MODULE, name: callable.name}, ...callable};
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
];
