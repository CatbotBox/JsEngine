import {ENTITIES_INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import type {Component, ComponentCtor, EntityQuery} from "@jsengine/engine/core";
import {UiText} from "@jsengine/engine/ui";

const TEXTS = {write: {text: UiText}};

export function writeNoticeText<Spec extends ComponentCtor<Component>[]>(texts: EntityQuery<Spec>, shown: string, foreground: UiText["foreground"]): void {
    texts.stream(TEXTS, ENTITIES_INCLUDING_DISABLED).consume(({text}) => {
        if (text.text === shown && text.foreground === foreground) return Unchanged;
        text.text = shown;
        text.foreground = foreground;
        return undefined;
    });
}
