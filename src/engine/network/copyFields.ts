export function copyFields<To, Field extends keyof To>(from: Readonly<Pick<To, Field>>, to: To, fields: readonly Field[]): boolean {
    let changed = false;
    for (const field of fields) {
        if (to[field] === from[field]) continue;
        to[field] = from[field];
        changed = true;
    }
    return changed;
}
