import type {Entity} from "../core";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {TextColor} from "../rendering/textColor";
import type {FlexFieldContent} from "./layout/flexStyle";
import {UNLIMITED_LENGTH} from "./text/textEditing";
import {UiNodeComponent} from "./uiNodeComponent";
import {UiRect} from "./uiRect";
import {UiState} from "./uiState";
import {UiTextFieldState} from "./uiTextFieldState";

export class UiTextField extends UiNodeComponent implements FlexFieldContent {
    public text = "";
    public placeholder = "";
    public maxLength = UNLIMITED_LENGTH;
    public selectOnFocus = true;
    public foreground: TextColor = TextColor.DEFAULT;
    public placeholderColor: TextColor = TextColor.BRIGHT_BLACK;
    public selectionBackground: TextColor = TextColor.BLUE;
    public caretColor: TextColor = TextColor.WHITE;

    public override setup(entity: Entity, entityManager: EntityWriteOptions): void {
        entityManager.addComponents(entity, [new UiRect(), new UiState(), new UiTextFieldState()]);
    }
}
