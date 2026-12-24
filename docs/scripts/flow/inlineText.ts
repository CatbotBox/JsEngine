import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import type {InlineTarget} from "./flowRun";

export type InlineLook = "unpainted" | "plain" | "idle" | "pointed";

export const NO_LINK = "";
export const NO_WORD = "";
export const NO_WORLD = -1;

export class InlineText extends Component {
    public link = NO_LINK;
    public word = NO_WORD;
    public world = NO_WORLD;
    public underline: Entity = NULL_ENTITY;
    public shown: InlineLook = "unpainted";
    public colour: TextColor = TextColor.DEFAULT;

    public static of({link, word, world}: InlineTarget, underline: Entity): InlineText {
        return Object.assign(new InlineText(), {link, word, world, underline});
    }
}
