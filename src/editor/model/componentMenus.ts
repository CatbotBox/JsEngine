import {commandEntryFor, MENU_SEPARATOR} from "./commandMenuEntries";
import type {MenuEntry} from "./commandMenuEntries";
import type {ComponentCommands, ComponentTarget} from "./componentCommands";
import {extractableImageFieldKeys, patternFileFieldKeys} from "./imageExtraction";

export function componentMenu(component: ComponentCommands, target: ComponentTarget): MenuEntry[] {
    const entries: MenuEntry[] = [
        commandEntryFor(component.reset, target),
        commandEntryFor(component.remove, target),
        MENU_SEPARATOR,
        commandEntryFor(component.copyValues, target),
        commandEntryFor(component.pasteValues, target),
    ];
    const extractableKeys = extractableImageFieldKeys(target.first);
    const patternFileKeys = patternFileFieldKeys(target.first);
    if (extractableKeys.length + patternFileKeys.length > 0) entries.push(MENU_SEPARATOR);
    for (const key of extractableKeys) entries.push(commandEntryFor(component.extractImage, {entities: target.entities, typeName: target.typeName, key}));
    for (const key of patternFileKeys) entries.push(commandEntryFor(component.inlinePattern, {entities: target.entities, typeName: target.typeName, key}));
    return entries;
}
