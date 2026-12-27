import * as ts from "typescript";
import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import type {ProjectSources} from "../generate/projectSources";

export type CallableRole = "parameter" | "result";

const ENTITY_TYPE_SYMBOL = "EntityBrandEnum";
const COLOR_TAG_PREFIX = "__@ColorTag@";
const VEC_TAG_PREFIX = "__@VecTag@";
const VEC_MUTABLE_PREFIX = "__@VecMut@";
const VECTOR_TYPES: ReadonlyMap<number, BlueprintValueType> = new Map<number, BlueprintValueType>([[2, "vec2"], [3, "vec3"]]);

function engineProperty(sources: ProjectSources, type: ts.Type, prefix: string): ts.Symbol | undefined {
    return sources.checker.getPropertiesOfType(type).find(property => String(property.escapedName).startsWith(prefix) && sources.isEngineSymbol(property));
}

function vectorTypeOf(sources: ProjectSources, type: ts.Type, role: CallableRole): BlueprintValueType | undefined {
    const tag = engineProperty(sources, type, VEC_TAG_PREFIX);
    if (tag === undefined) return undefined;
    if (role === "parameter" && engineProperty(sources, type, VEC_MUTABLE_PREFIX) !== undefined) return undefined;
    const length = sources.checker.getTypeOfSymbol(tag);
    return length.isNumberLiteral() ? VECTOR_TYPES.get(length.value) : undefined;
}

function isEngineEntity(sources: ProjectSources, type: ts.Type): boolean {
    const symbol = type.symbol;
    return (type.flags & ts.TypeFlags.Enum) !== 0 && symbol !== undefined && symbol.name === ENTITY_TYPE_SYMBOL && sources.isEngineSymbol(symbol);
}

export function isEngineColor(sources: ProjectSources, type: ts.Type): boolean {
    return engineProperty(sources, type, COLOR_TAG_PREFIX) !== undefined;
}

export function pinTypeOf(sources: ProjectSources, type: ts.Type, role: CallableRole): BlueprintValueType | undefined {
    if (type.flags === ts.TypeFlags.Number || isEngineColor(sources, type)) return "number";
    if (type.flags === ts.TypeFlags.String) return "string";
    if ((type.flags & ts.TypeFlags.Boolean) !== 0) return "boolean";
    if (isEngineEntity(sources, type)) return "entity";
    return vectorTypeOf(sources, type, role);
}
