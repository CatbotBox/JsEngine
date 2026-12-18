import {isBlueprintAssetType} from "../../engine/blueprints/blueprintValues";
import type {BlueprintAssetType, BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {ASSET_VALUE_TYPES, ENTITY_TYPE, NULL_ENTITY, READONLY_VEC_TYPE, VEC2, VEC3} from "./blueprintEngineNames";
import {VECTOR_LENGTHS, vectorText} from "./blueprintModule";
import type {BlueprintModule} from "./blueprintModule";
import {identifierFrom, lowerFirst, optionalPropertyAccess, propertyAccess, propertyKey} from "./blueprintNames";
import type {BlueprintNames} from "./blueprintNames";
import {atomic, compound} from "./blueprintNodeDefinition";
import type {BlueprintExpression, BlueprintFieldOwner, BlueprintFieldReference} from "./blueprintNodeDefinition";
import {ROW_PARAMETER} from "./blueprintPass";
import type {PassEmitter, RowEntry} from "./blueprintPass";

const MEMBER_PREFIX = "_";
const RESOURCE_MEMBER_SUFFIX = "Resource";
const LOOKUP_MEMBER_SUFFIX = "Lookup";
const READ_ONLY_HINT = "READ_ONLY";
const READ_ONLY_VALUE = "true";
const SCALAR_FALLBACKS: Readonly<Record<"number" | "integer" | "boolean" | "string", string>> = {number: "0", integer: "0", boolean: "false", string: "\"\""};
const STREAMED_ASSET_TYPE = "unknown";

export interface MemberUse {
    readonly member: string;
    readonly className: string;
}

export class FieldAccess {
    public readonly resources = new Map<string, MemberUse>();
    public readonly lookups = new Map<string, MemberUse>();

    public constructor(private readonly module: BlueprintModule, private readonly members: BlueprintNames) {
    }

    public readField(pass: PassEmitter, field: BlueprintFieldReference): BlueprintExpression {
        if (field.owner.role === "resource") return atomic(propertyAccess(`this.${this.resource(field.owner)}`, field.key));
        const entry = pass.row(field.owner);
        entry.readFields.set(field.key, field.type);
        const row = `${ROW_PARAMETER}.${entry.key}`;
        const access = entry.mode === "optional" ? optionalPropertyAccess(row, field.key) : propertyAccess(row, field.key);
        if (isBlueprintAssetType(field.type)) return atomic(`(${access} as ${this.assetTypeText(field.type)})`);
        return entry.mode === "optional" ? this.withFallback(access, field.type) : atomic(access);
    }

    public readComponent(pass: PassEmitter, owner: BlueprintFieldOwner, typeText: string): BlueprintExpression {
        const entry = pass.row(owner);
        entry.componentType = typeText;
        return atomic(`${ROW_PARAMETER}.${entry.key}`);
    }

    public readEntityField(field: BlueprintFieldReference, entity: string): BlueprintExpression {
        const component = `${this.lookup(field.owner)}.tryGetComponent(${entity}, ${this.readOnly()})`;
        return this.withFallback(optionalPropertyAccess(component, field.key), field.type);
    }

    public writeTarget(pass: PassEmitter, field: BlueprintFieldReference): string {
        if (!field.owner.present) throw new Error(`${field.owner.name} is not required, so its fields cannot be set`);
        const entry = pass.row(field.owner);
        entry.mode = "write";
        pass.writes = true;
        return propertyAccess(`${ROW_PARAMETER}.${entry.key}`, field.key);
    }

    public lookup(owner: BlueprintFieldOwner): string {
        return `this.${this.member(this.lookups, owner, LOOKUP_MEMBER_SUFFIX)}`;
    }

    public resource(owner: BlueprintFieldOwner): string {
        return this.member(this.resources, owner, RESOURCE_MEMBER_SUFFIX);
    }

    public readOnly(): string {
        return this.module.constant(READ_ONLY_HINT, READ_ONLY_VALUE);
    }

    public classOf(owner: BlueprintFieldOwner): string {
        return owner.source === undefined ? this.module.componentName : this.module.value(owner.source);
    }

    public rowTypeOf(entry: RowEntry): string {
        if (entry.mode === "write") return this.classOf(entry.owner);
        if (entry.componentType !== undefined) return entry.mode === "optional" ? `${entry.componentType} | undefined` : entry.componentType;
        const fields = [...entry.readFields].map(([key, type]) => `readonly ${propertyKey(key)}: ${this.fieldTypeText(type)}`).join("; ");
        return entry.mode === "optional" ? `{${fields}} | undefined` : `{${fields}}`;
    }

    private member(uses: Map<string, MemberUse>, owner: BlueprintFieldOwner, suffix: string): string {
        const known = uses.get(owner.name);
        if (known !== undefined) return known.member;
        const member = this.members.claim(`${MEMBER_PREFIX}${identifierFrom(lowerFirst(owner.name))}${suffix}`);
        uses.set(owner.name, {member, className: this.classOf(owner)});
        return member;
    }

    public withFallback(optionalAccess: string, type: BlueprintValueType): BlueprintExpression {
        if (isBlueprintAssetType(type)) return atomic(optionalAccess);
        return compound(`${optionalAccess} ?? ${this.fallbackOf(type)}`);
    }

    public fallbackOf(type: BlueprintValueType): string {
        switch (type) {
            case "vec2":
                return this.module.constant("ZERO_VEC2", vectorText(this.module.value(VEC2), []));
            case "vec3":
                return this.module.constant("ZERO_VEC3", vectorText(this.module.value(VEC3), []));
            case "entity":
                return this.module.value(NULL_ENTITY);
            case "number":
            case "integer":
            case "boolean":
            case "string":
                return SCALAR_FALLBACKS[type];
            default:
                throw new Error(`${type} fields have no fallback value`);
        }
    }

    private fieldTypeText(type: BlueprintValueType): string {
        switch (type) {
            case "number":
            case "integer":
                return "number";
            case "vec2":
            case "vec3":
                return `${this.module.type(READONLY_VEC_TYPE)}<${VECTOR_LENGTHS[type]}>`;
            case "entity":
                return this.module.type(ENTITY_TYPE);
            case "boolean":
            case "string":
                return type;
            default:
                return STREAMED_ASSET_TYPE;
        }
    }

    private assetTypeText(type: BlueprintAssetType): string {
        return `${this.module.type(ASSET_VALUE_TYPES[type])} | undefined`;
    }
}
