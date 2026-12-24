import type {InlineTarget, TargetReach} from "../flow/flowRun";
import {NO_LINK, NO_WORLD} from "../flow/inlineText";

const CLASS_NAME = /^[A-Z]\w*$/;
const AROUND_CLASS_NAMES = /((?<![\w$])[A-Z]\w*(?![\w$]))/;

export function isClassName(text: string): boolean {
    return CLASS_NAME.test(text);
}

export function splitAtClassNames(text: string): readonly string[] {
    return text.split(AROUND_CLASS_NAMES).filter(part => part !== "");
}

export function nameTarget(word: string, world: number, reach: TargetReach): InlineTarget | undefined {
    return world === NO_WORLD ? undefined : {link: NO_LINK, word, world, reach};
}
