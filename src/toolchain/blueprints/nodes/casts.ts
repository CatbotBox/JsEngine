import {PHYSICS_CASTS} from "../blueprintEngineNames";
import {identifierFrom} from "../blueprintNames";
import {atomic, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, dataOutput, execInput, execOutput, optionalInput} from "../blueprintPins";
import {PHYSICS_CATEGORY} from "./contacts";

const ORIGIN_PIN = "origin";
const DIRECTION_PIN = "direction";
const MAX_DISTANCE_PIN = "maxDistance";
const DISTANCE_PIN = "distance";
const IGNORE_PIN = "ignore";
const HIT_PIN = "hit";
const MISSED_PIN = "missed";
const ENTITY_PIN = "entity";
const POINT_PIN = "point";
const NORMAL_PIN = "normal";
const CASTS_SUFFIX = "Casts";
const HIT_HINT = "hit";
const ARGUMENT_SEPARATOR = ", ";
const HIT_OUTPUTS: Readonly<Record<string, string>> = {[ENTITY_PIN]: "entity", [DISTANCE_PIN]: "distanceUnits", [POINT_PIN]: "point", [NORMAL_PIN]: "normal"};

function emitHitOutputs(context: StatementContext, casts: string): void {
    const read = Object.keys(HIT_OUTPUTS).filter(pin => context.isRead(pin));
    if (read.length === 0) return;
    const hit = context.local(HIT_HINT);
    context.line(`const ${hit} = ${casts}.hit;`);
    for (const pin of read) context.give(pin, atomic(`${hit}.${HIT_OUTPUTS[pin]}`));
}

function emitRaycast(context: StatementContext): void {
    const whenHit = context.isLinked(HIT_PIN), whenMissed = context.isLinked(MISSED_PIN);
    if (!whenHit && !whenMissed) return;
    const casts = context.systemMember(identifierFrom(`${context.nodeId}${CASTS_SUFFIX}`), `new ${context.value(PHYSICS_CASTS)}(this)`);
    const ignore = context.isGiven(IGNORE_PIN) ? [context.input(IGNORE_PIN).text] : [];
    const argumentsText = [context.input(ORIGIN_PIN).text, context.input(DIRECTION_PIN).text, context.input(MAX_DISTANCE_PIN).text, ...ignore].join(ARGUMENT_SEPARATOR);
    const cast = `${casts}.raycast(${argumentsText})`;
    context.line(`if (${whenHit ? cast : `!${cast}`}) {`);
    context.indented(() => {
        if (!whenHit) {
            context.exec(MISSED_PIN);
            return;
        }
        emitHitOutputs(context, casts);
        context.exec(HIT_PIN);
    });
    if (whenHit && whenMissed) {
        context.line("} else {");
        context.indented(() => context.exec(MISSED_PIN));
    }
    context.line("}");
}

export const RAYCAST_NODE: StatementNodeDefinition = {
    type: "physics.raycast",
    title: "Raycast",
    category: PHYSICS_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    frameOnly: "casts",
    pins: () => [
        execInput(),
        dataInput(ORIGIN_PIN, "vec3"),
        dataInput(DIRECTION_PIN, "vec3"),
        dataInput(MAX_DISTANCE_PIN, "number"),
        optionalInput(IGNORE_PIN, "entity"),
        execOutput(HIT_PIN),
        execOutput(MISSED_PIN),
        dataOutput(ENTITY_PIN, "entity"),
        dataOutput(DISTANCE_PIN, "number"),
        dataOutput(POINT_PIN, "vec3"),
        dataOutput(NORMAL_PIN, "vec3"),
    ],
    emit: emitRaycast,
};

export const CAST_NODES: readonly StatementNodeDefinition[] = [RAYCAST_NODE];
