import type {DeviceHint} from "../../input/deviceHint";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiText} from "../node/uiText";

export class ControlHintText extends UiNodeComponent implements DeviceHint {
    static override readonly requires = [UiText];

    public keys = "";
    public pad = "";
    public touch = "";
}
