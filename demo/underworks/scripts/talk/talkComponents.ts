import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {UNDERWORKS_CATEGORY} from "../land/groundComponents";

export const NOT_HEARD_YET = -1;

const NOTHING = 0;
const LONG_AGO_MS = Number.POSITIVE_INFINITY;

export class Saying extends Component {
    public static readonly schema = componentSchema(Saying, "Saying").integer("phrase").replicated().integer("times").replicated().category(UNDERWORKS_CATEGORY).build();

    public phrase: Int = NOTHING;
    public times: Int = NOTHING;
}

export class SpeechBubble extends Component {
    public static readonly schema = componentSchema(SpeechBubble, "SpeechBubble").category(UNDERWORKS_CATEGORY).build();

    public heardTimes = NOT_HEARD_YET;
    public sinceSaidMs = LONG_AGO_MS;
}

export class PhrasePanel extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;
}

export class PhraseButton extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;

    public phrase: Int = NOTHING;
}
