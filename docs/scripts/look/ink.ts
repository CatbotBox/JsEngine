import {Component} from "@jsengine/engine/core";

export class Ink extends Component {
    public text = "";
    public fill = "";
    public activeFill = "";

    public static of(inks: Partial<Pick<Ink, "text" | "fill" | "activeFill">>): Ink {
        return Object.assign(new Ink(), inks);
    }
}
