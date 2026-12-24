const NAME_SEPARATOR = ", ";
const LAST_NAME_SEPARATOR = " and ";

export function listedNames(names: readonly string[]): string {
    const last = names[names.length - 1];
    return names.length === 1 ? last : `${names.slice(0, -1).join(NAME_SEPARATOR)}${LAST_NAME_SEPARATOR}${last}`;
}
