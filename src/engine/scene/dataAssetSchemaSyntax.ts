import {dataAssetLabel} from "./dataAssetDocument";
import type {EnumMember} from "./fieldSchema";

export const SCHEMA_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const MEMBER_SEPARATOR = "|";
const MEMBER_VALUE_SEPARATOR = "=";

export function schemaError(path: string | undefined, keyPath: string, problem: string): Error {
    return new Error(`${dataAssetLabel(path)}: ${keyPath}: ${problem}`);
}

function memberOf(spelled: string, fail: (problem: string) => Error): EnumMember {
    const separatorAt = spelled.indexOf(MEMBER_VALUE_SEPARATOR);
    const name = separatorAt < 0 ? spelled : spelled.slice(0, separatorAt);
    const value = separatorAt < 0 ? spelled : spelled.slice(separatorAt + MEMBER_VALUE_SEPARATOR.length);
    if (!SCHEMA_IDENTIFIER.test(name) || value.length === 0) throw fail(`"${spelled}" is not an enum member; write Name=value or name`);
    return {name, value};
}

export function parseEnumMembers(spelledMembers: string, fail: (problem: string) => Error): EnumMember[] {
    const members = spelledMembers.split(MEMBER_SEPARATOR).map(spelled => memberOf(spelled, fail));
    const repeated = members.find((member, index) => members.findIndex(other => other.name === member.name || other.value === member.value) !== index);
    if (repeated !== undefined) throw fail(`enum member "${repeated.name}" repeats a name or value`);
    return members;
}
