import {INCLUDING_DISABLED, NULL_ENTITY} from "../blueprintEngineNames";
import {identifierFrom} from "../blueprintNames";
import {atomic, compound} from "../blueprintNodeDefinition";
import type {EntityFilter, ExpressionNodeDefinition, StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {dataOutput, execInput, execOutput} from "../blueprintPins";
import {countMethod, FILTER_SETTINGS, filteredPins, filterTitle, nodeFilter, QUERIES_CATEGORY} from "./queryFilters";

const FOR_EACH_TITLE = "For Each With";
const COUNT_TITLE = "Count With";
const FIRST_TITLE = "First With";
const BODY_PIN = "body";
const COMPLETED_PIN = "completed";
const ENTITY_PIN = "entity";
const INDEX_PIN = "index";
const COUNT_PIN = "count";
const FOUND_PIN = "found";
const ARCHETYPE_SUFFIX = "Archetype";
const ROW_SUFFIX = "Row";
const ENTITY_SUFFIX = "Entity";
const INDEX_SUFFIX = "Index";
const FIRST_ROW_TEXT = "0";
const ENABLED_ONLY_OPTIONS = "";

function emitLoop(context: StatementContext, filter: EntityFilter): void {
    const named = (suffix: string) => context.local(identifierFrom(`${context.nodeId}${suffix}`));
    const archetype = named(ARCHETYPE_SUFFIX), row = named(ROW_SUFFIX);
    const index = context.isRead(INDEX_PIN) ? named(INDEX_SUFFIX) : undefined;
    const step = index === undefined ? `${row}++` : `${row}++, ${index}++`;
    if (index !== undefined) context.line(`let ${index} = ${FIRST_ROW_TEXT};`);
    context.line(`for (const ${archetype} of ${context.entityQuery(filter)}.archetypes) {`);
    context.indented(() => {
        context.line(`for (let ${row} = ${FIRST_ROW_TEXT}; ${row} < ${archetype}.${countMethod(filter)}; ${step}) {`);
        context.indented(() => {
            context.traceRun();
            if (context.isRead(ENTITY_PIN)) {
                const entity = named(ENTITY_SUFFIX);
                context.line(`const ${entity} = ${archetype}.getEntityAtIndex(${row});`);
                context.give(ENTITY_PIN, atomic(entity));
            }
            if (index !== undefined) context.give(INDEX_PIN, atomic(index));
            context.exec(BODY_PIN);
        });
        context.line("}");
    });
    context.line("}");
}

export const FOR_EACH_NODE: StatementNodeDefinition = {
    type: "query.forEach",
    title: FOR_EACH_TITLE,
    category: QUERIES_CATEGORY,
    kind: "statement",
    settings: FILTER_SETTINGS,
    pins: setup => filteredPins(setup, [execInput(), execOutput(BODY_PIN), execOutput(COMPLETED_PIN), dataOutput(ENTITY_PIN, "entity"), dataOutput(INDEX_PIN, "integer")]),
    titleOf: filterTitle(FOR_EACH_TITLE),
    emit: context => {
        if (context.isLinked(BODY_PIN)) emitLoop(context, nodeFilter(context.settings));
        context.exec(COMPLETED_PIN);
    },
};

export const COUNT_NODE: ExpressionNodeDefinition = {
    type: "query.count",
    title: COUNT_TITLE,
    category: QUERIES_CATEGORY,
    kind: "expression",
    settings: FILTER_SETTINGS,
    pins: setup => filteredPins(setup, [dataOutput(COUNT_PIN, "integer")]),
    titleOf: filterTitle(COUNT_TITLE),
    emit: context => {
        const filter = nodeFilter(context.settings);
        return atomic(`${context.entityQuery(filter)}.${countMethod(filter)}()`);
    },
};

export const FIRST_NODE: ExpressionNodeDefinition = {
    type: "query.first",
    title: FIRST_TITLE,
    category: QUERIES_CATEGORY,
    kind: "expression",
    settings: FILTER_SETTINGS,
    pins: setup => filteredPins(setup, [dataOutput(ENTITY_PIN, "entity"), dataOutput(FOUND_PIN, "boolean")]),
    titleOf: filterTitle(FIRST_TITLE),
    emit: context => {
        const filter = nodeFilter(context.settings);
        const options = filter.includeDisabled ? context.value(INCLUDING_DISABLED) : ENABLED_ONLY_OPTIONS;
        const first = `${context.entityQuery(filter)}.firstEntity(${options})`;
        return context.output === FOUND_PIN ? compound(`${first} !== undefined`) : compound(`${first} ?? ${context.value(NULL_ENTITY)}`);
    },
};

export const QUERY_NODES: readonly (StatementNodeDefinition | ExpressionNodeDefinition)[] = [FOR_EACH_NODE, COUNT_NODE, FIRST_NODE];
