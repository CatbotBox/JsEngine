import type {CommandSpec} from "../commandRegistry";
import type {BlueprintCommandSource} from "./blueprintCommands";
import {EVENT_GRAPH, EVENT_GRAPH_TITLE, functionNamesOf} from "./blueprintShownGraph";
import type {BlueprintGraphName} from "./blueprintShownGraph";

export const SHOW_GRAPH_COMMAND_ID = "blueprint.showGraph";
export const SHOW_GRAPH_LABEL = "Show Graph";

const NO_GRAPHS: readonly BlueprintGraphName[] = [];

export function graphTitleOf(graph: BlueprintGraphName): string {
    return graph === EVENT_GRAPH ? EVENT_GRAPH_TITLE : graph;
}

export function showGraphSpec(source: BlueprintCommandSource, category: string, noBlueprintReason: string): CommandSpec<BlueprintGraphName> {
    const active = () => source.editors()?.active;
    return {
        id: SHOW_GRAPH_COMMAND_ID,
        category,
        label: SHOW_GRAPH_LABEL,
        labelFor: graphTitleOf,
        choices: () => {
            const state = active()?.fileState;
            return state === undefined ? NO_GRAPHS : [EVENT_GRAPH, ...functionNamesOf(state)];
        },
        checked: graph => active()?.graph === graph,
        disabledReason: () => active() === undefined ? noBlueprintReason : undefined,
        run: graph => active()?.showGraph(graph),
    };
}
