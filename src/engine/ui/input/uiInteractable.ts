import {UiNodeComponent} from "../node/uiNodeComponent";

export class UiInteractable extends UiNodeComponent {
    public click = true;
    public press = false;
    public wheel = false;
    public drag = false;
    public keys = false;
    public disabled = false;
}
