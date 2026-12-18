import {describe, expect, test} from "../../engine/testing/harness";
import {parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {eventParameterList, withRenamedEvent} from "../../editor/model/blueprints/blueprintCustomEventEdits";
import type {BlueprintState} from "../../editor/model/blueprints/blueprintGraphJson";
import {withoutParameter, withRenamedParameter} from "../../editor/model/blueprints/blueprintParameterEdits";
import {BLUEPRINT_REFERENCE_SETTINGS} from "../../editor/model/blueprints/blueprintReferenceSettings";
import type {BlueprintReferenceSetting} from "../../editor/model/blueprints/blueprintReferenceSettings";
import {withRenamesApplied} from "../../editor/model/blueprints/blueprintRenameRewrites";
import {blueprintRenamesOf} from "../../editor/model/blueprints/blueprintRenames";
import {moverUserState, USER_PATH} from "../../editor/model/blueprints/blueprintRenameTestGraph";
import {GRAPH_PATH, interopState} from "../../editor/model/blueprints/blueprintTestGraph";
import {withRenamedVariable} from "../../editor/model/blueprints/blueprintVariableEdits";
import {variableFieldOf} from "./blueprintCatalog";
import type {BlueprintCatalog, BlueprintCatalogType} from "./blueprintCatalog";
import {declaredCustomEvents} from "./blueprintCustomEvents";
import {blueprintFixtureCatalog} from "./blueprintFixtures";
import {graphModuleNames} from "./blueprintGraphBodies";
import {BLUEPRINT_NODES} from "./blueprintNodes";
import {settingKindsOf} from "./blueprintSettingKinds";
import {compileBlueprint} from "./compileBlueprint";

const REFERENCE_KINDS: ReadonlySet<string> = new Set(["field", "component", "components", "raisedEvent"]);
const REFERENCING_NODES: readonly string[] = ["raiseScored", "raiseInFunction", "readAmount", "hasMover"];
const GRAPH_MODULE = "./mover";
const SCORED = eventParameterList("scored");

function byType<Reference extends Pick<BlueprintReferenceSetting, "type">>(references: readonly Reference[]): readonly Reference[] {
    return [...references].sort((a, b) => a.type.localeCompare(b.type));
}

function catalogWith(graph: BlueprintState): BlueprintCatalog {
    const document = parseBlueprintFile(graph, GRAPH_PATH), catalog = blueprintFixtureCatalog(), name = document.component.name;
    const type: BlueprintCatalogType = {
        name,
        role: "component",
        source: {module: GRAPH_MODULE, name},
        fields: new Map(document.variables.map(variable => [variable.name, variableFieldOf(variable)])),
        blueprintPath: GRAPH_PATH,
        events: declaredCustomEvents(document.nodes, graphModuleNames(document)),
    };
    return {...catalog, types: new Map([...catalog.types, [name, type]])};
}

function referenceProblems(user: BlueprintState, graph: BlueprintState): readonly (string | undefined)[] {
    const problems = compileBlueprint(parseBlueprintFile(user, USER_PATH), catalogWith(graph), USER_PATH).problems;
    return problems.map(problem => problem.nodeId).filter(nodeId => nodeId !== undefined && REFERENCING_NODES.includes(nodeId));
}

describe("blueprint renames against the compiler", () => {
    test("the editor's table of nodes that name a component matches the node definitions' field, component, component list and raised event settings", () => {
        const defined = [...BLUEPRINT_NODES].flatMap(([type, definition]) => [...settingKindsOf(definition)]
            .filter(([, kind]) => REFERENCE_KINDS.has(kind))
            .map(([setting, kind]) => ({type, setting, kind})));
        expect(byType(BLUEPRINT_REFERENCE_SETTINGS)).toEqual(byType(defined));
    });

    test("another graph that breaks on a renamed event, parameter, variable or component compiles its references again once the renames are applied", () => {
        const savings = [
            withRenamedEvent(interopState(), "scored", "hit"),
            withRenamedParameter(interopState(), SCORED, "points", "amount"),
            withoutParameter(interopState(), SCORED, "points"),
            withRenamedVariable(interopState(), "amount", "speed"),
            {...interopState(), component: {name: "Walker", category: "Blueprints", requires: [], includeDisabled: false}},
        ];
        expect(referenceProblems(moverUserState(), interopState())).toEqual([]);
        for (const saving of savings) {
            const rewritten = withRenamesApplied(moverUserState(), blueprintRenamesOf(interopState(), saving));
            expect([referenceProblems(moverUserState(), saving).length > 0, referenceProblems(rewritten, saving)]).toEqual([true, []]);
        }
    });
});
