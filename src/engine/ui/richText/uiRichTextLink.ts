import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {UiFocusable} from "../input/uiFocusable";
import {UiInteractable} from "../input/uiInteractable";
import {UiNodeComponent} from "../node/uiNodeComponent";

const NO_SPAN_INDEX = -1;

export class UiRichTextLink extends UiNodeComponent {
    static override readonly requires = [UiInteractable, UiFocusable];

    public richText: Entity = NULL_ENTITY;
    public link = "";
    public spanIndex = NO_SPAN_INDEX;
}

export class UiRichTextLinkPiece extends Component {
    public richText: Entity = NULL_ENTITY;
    public link: Entity = NULL_ENTITY;
}
