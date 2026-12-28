import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema, resourceSchema, structFields} from "../scene/componentSchemaBuilder";
import type {NumberFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {FieldType, StructFieldType} from "../scene/fieldSchema";
import type {SchemaEntry} from "../scene/schemaEntries";
import {UI_ALIGNS, UI_BORDER_STYLES, UI_DIRECTIONS, UI_JUSTIFIES, UI_SCROLLBAR_MODES, UI_SIZE_MODES, UI_TEXT_ALIGNS, UI_TEXT_OVERFLOWS, UI_TEXT_WRAPS} from "./layout/flexStyle";
import {UiBlocksGameInput} from "./input/uiBlocksGameInput";
import {UiBox} from "./node/uiBox";
import {UI_BUTTON_BORDERS, UiButton} from "./controls/uiButton";
import {UI_BUTTON_THEME_RESOURCE_NAME, UiButtonTheme} from "./controls/uiButtonTheme";
import {UiColorField} from "./fields/uiColorField";
import {UiColorFieldState} from "./fields/uiColorFieldState";
import {UI_COLOR_FIELD_THEME_RESOURCE_NAME, UiColorFieldTheme} from "./fields/uiColorFieldTheme";
import {UiColorPicker} from "./fields/uiColorPicker";
import {UiColorPickerPart} from "./fields/uiColorPickerPart";
import {UI_GLYPH_SOURCES, UiDisplaySettings} from "./node/uiDisplaySettings";
import {UiDock} from "./dock/uiDock";
import {UiDockPart} from "./dock/uiDockPart";
import {UiDockState} from "./dock/uiDockState";
import {UI_DOCK_THEME_RESOURCE_NAME, UiDockTheme} from "./dock/uiDockTheme";
import {UiDraggable} from "./input/uiDraggable";
import {UiDropdown} from "./dropdown/uiDropdown";
import {UiDropdownState} from "./dropdown/uiDropdownState";
import {UI_DROPDOWN_THEME_RESOURCE_NAME, UiDropdownTheme} from "./dropdown/uiDropdownTheme";
import {UI_DROP_ZONE_MODES, UiDropTarget} from "./input/uiDropTarget";
import {UiFocusable} from "./input/uiFocusable";
import {UiFoldout} from "./foldout/uiFoldout";
import {UI_FOLDOUT_PART_ROLES, UiFoldoutPart} from "./foldout/uiFoldoutPart";
import {UiFoldoutState} from "./foldout/uiFoldoutState";
import {UI_FOLDOUT_THEME_RESOURCE_NAME, UiFoldoutTheme} from "./foldout/uiFoldoutTheme";
import {UiFocusScope} from "./input/uiFocusScope";
import {UI_HIT_TEST_MODES, UiHitTest} from "./input/uiHitTest";
import {UI_IMAGE_FITS, UiImage} from "./node/uiImage";
import {UiInteractable} from "./input/uiInteractable";
import {UiLayout} from "./node/uiLayout";
import {UI_LIST_SELECTION_MODES, UiList} from "./list/uiList";
import {UiListRow} from "./list/uiListRow";
import {UiListSpacer} from "./list/uiListSpacer";
import {UiListSelection} from "./list/uiListSelection";
import {UiListState} from "./list/uiListState";
import {UI_LIST_THEME_RESOURCE_NAME, UiListTheme} from "./list/uiListTheme";
import {UiMenu} from "./menu/uiMenu";
import {UiMenuBar} from "./menu/uiMenuBar";
import {UiMenuBarState} from "./menu/uiMenuBarState";
import {UiMenuBarTitle} from "./menu/uiMenuBarTitle";
import {UiMenuRow} from "./menu/uiMenuRow";
import {UiMenuState} from "./menu/uiMenuState";
import {UI_MENU_CHECK_INDENTS, UI_MENU_SHORTCUT_LAYOUTS, UI_MENU_THEME_RESOURCE_NAME, UiMenuTheme} from "./menu/uiMenuTheme";
import {UiModal} from "./popup/uiModal";
import {UI_MODAL_THEME_RESOURCE_NAME, UiModalTheme} from "./popup/uiModalTheme";
import {UiNumberField} from "./fields/uiNumberField";
import {UiOffset} from "./node/uiOffset";
import {UiBindButton} from "./binding/uiBindButton";
import {UiBindButtonState} from "./binding/uiBindButtonState";
import {UI_PICKER_ITEM_LISTINGS, UiPicker, UiPickerItem} from "./picker/uiPicker";
import {UiPickerList} from "./picker/uiPickerList";
import {UiPickerState} from "./picker/uiPickerState";
import {UI_PICKER_THEME_RESOURCE_NAME, UiPickerTheme} from "./picker/uiPickerTheme";
import {UI_POPUP_PLACEMENTS, UI_POPUP_SIDE_PLACEMENTS, UiPopup} from "./popup/uiPopup";
import {UiRect} from "./node/uiRect";
import {UiScale} from "./node/uiScale";
import {UiScroll} from "./node/uiScroll";
import {UiShortcut} from "./input/uiShortcut";
import {UiSlider} from "./controls/uiSlider";
import {UiSplit} from "./dock/uiSplit";
import {UiSplitHandle} from "./dock/uiSplitHandle";
import {UiSplitState} from "./dock/uiSplitState";
import {UI_SPLIT_THEME_RESOURCE_NAME, UI_SPLITTER_LOOKS, UiSplitTheme} from "./dock/uiSplitTheme";
import {UI_SLIDER_THEME_RESOURCE_NAME, UiSliderTheme} from "./controls/uiSliderTheme";
import {UiSize} from "./node/uiSize";
import {UiSortOrder} from "./node/uiSortOrder";
import {UiState} from "./node/uiState";
import {UiTabs} from "./dock/uiTabs";
import {UI_TABS_PART_ROLES, UiTabsPart} from "./dock/uiTabsPart";
import {UiTabsState} from "./dock/uiTabsState";
import {UI_TABS_THEME_RESOURCE_NAME, UiTabsTheme} from "./dock/uiTabsTheme";
import {UiText} from "./node/uiText";
import {UiTextField} from "./textField/uiTextField";
import {UiTextFieldState} from "./textField/uiTextFieldState";
import {UI_TOGGLE_LOOK_CHOICES, UiToggle} from "./controls/uiToggle";
import {UI_TOGGLE_LOOKS, UI_TOGGLE_THEME_RESOURCE_NAME, UiToggleTheme} from "./controls/uiToggleTheme";
import {UiTooltip} from "./popup/uiTooltip";
import {UI_TOOLTIP_THEME_RESOURCE_NAME, UiTooltipTheme} from "./popup/uiTooltipTheme";
import {UI_TREE_THEME_RESOURCE_NAME, UiTreeTheme} from "./list/uiTreeTheme";
import {UiTreeRename} from "./list/uiTreeRename";
import {UiTreeView} from "./list/uiTreeView";
import {UiTreeViewRow} from "./list/uiTreeViewRow";
import {UiTreeViewState} from "./list/uiTreeViewState";
import {UiVectorField} from "./fields/uiVectorField";
import {UI_VECTOR_FIELD_PART_ROLES, UiVectorFieldPart} from "./fields/uiVectorFieldPart";
import {UiVectorFieldState} from "./fields/uiVectorFieldState";
import {UI_VECTOR_FIELD_THEME_RESOURCE_NAME, UiVectorFieldTheme} from "./fields/uiVectorFieldTheme";
import {UiWholeScreen} from "./node/uiWholeScreen";
import {UiWorldView} from "./node/uiWorldView";

const UNCAPPED_SIZE: NumberFieldBuildOptions = {uncapped: true};
const UNCAPPED_MAXIMUM: NumberFieldBuildOptions = {uncapped: true};
const SPLIT_LENGTH_FIELD: FieldType = {kind: "number"};
const LIST_ROW_INDEX_FIELD: FieldType = {kind: "integer"};
const HIDDEN_BODY_ENTITY_FIELD: FieldType = {kind: "entity", nullable: false};
const UI_PICKER_ITEM_TYPE_NAME = "UiPickerItem";

function pickerItemFieldType(): StructFieldType {
    return {
        kind: "struct",
        typeName: UI_PICKER_ITEM_TYPE_NAME,
        fields: structFields<UiPickerItem>().string("label").string("group").string("detail").boolean("disabled").enum("listing", UI_PICKER_ITEM_LISTINGS).boolean("keepsOpen").build(),
        create: () => new UiPickerItem(),
    };
}

export const UI_SCALE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiScale, "UiScale").number("scale").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_SORT_ORDER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiSortOrder, "UiSortOrder").number("order").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_BLOCKS_GAME_INPUT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiBlocksGameInput, "UiBlocksGameInput").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_WHOLE_SCREEN_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiWholeScreen, "UiWholeScreen").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_LAYOUT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiLayout, "UiLayout").enum("direction", UI_DIRECTIONS)
        .number("paddingLeft").number("paddingTop").number("paddingRight").number("paddingBottom").number("gap")
        .enum("justify", UI_JUSTIFIES).enum("align", UI_ALIGNS).boolean("clip").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_SIZE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiSize, "UiSize").enum("widthMode", UI_SIZE_MODES).enum("heightMode", UI_SIZE_MODES)
        .number("width").number("height").number("minWidth").number("maxWidth", UNCAPPED_SIZE).number("minHeight").number("maxHeight", UNCAPPED_SIZE)
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_OFFSET_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiOffset, "UiOffset").number("x").number("y").number("anchorX").number("anchorY").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TEXT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiText, "UiText").string("text").textColor("foreground").textColor("background").enum("wrap", UI_TEXT_WRAPS)
        .enum("overflow", UI_TEXT_OVERFLOWS).enum("alignX", UI_TEXT_ALIGNS).category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_IMAGE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiImage, "UiImage").spriteImage("image").rgb("tint").number("opacity").enum("fit", UI_IMAGE_FITS).category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_WORLD_VIEW_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiWorldView, "UiWorldView").number("pixelScale").number("zoom").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_SCROLL_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiScroll, "UiScroll").number("scrollX").number("scrollY").boolean("horizontalScrollEnabled").boolean("verticalScrollEnabled").number("wheelStepUnits")
        .enum("scrollbar", UI_SCROLLBAR_MODES).textColor("trackColor").textColor("thumbColor")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_RECT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiRect, "UiRect").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_BOX_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiBox, "UiBox").textColor("background").textColor("hoveredBackground").textColor("pressedBackground")
        .textColor("focusedBackground").textColor("disabledBackground").enum("border", UI_BORDER_STYLES).textColor("borderColor").textColor("hoveredBorderColor")
        .textColor("pressedBorderColor").textColor("focusedBorderColor").textColor("disabledBorderColor").number("cornerRadius").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_BUTTON_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiButtonTheme, UI_BUTTON_THEME_RESOURCE_NAME).textColor("foreground").textColor("disabledForeground").textColor("background")
        .textColor("hoveredBackground").textColor("pressedBackground").textColor("focusedBackground").textColor("disabledBackground").enum("border", UI_BORDER_STYLES)
        .textColor("borderColor").textColor("hoveredBorderColor").textColor("pressedBorderColor").textColor("focusedBorderColor").textColor("disabledBorderColor")
        .number("cornerRadius").number("paddingX").number("paddingY").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_BUTTON_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiButton, "UiButton").textColor("foreground").textColor("disabledForeground").textColor("background").textColor("hoveredBackground")
        .textColor("pressedBackground").textColor("focusedBackground").textColor("disabledBackground").enum("border", UI_BUTTON_BORDERS).textColor("borderColor")
        .textColor("hoveredBorderColor").textColor("pressedBorderColor").textColor("focusedBorderColor").textColor("disabledBorderColor")
        .nullableNumber("cornerRadius").nullableNumber("paddingX").nullableNumber("paddingY").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TOGGLE_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiToggleTheme, UI_TOGGLE_THEME_RESOURCE_NAME).enum("look", UI_TOGGLE_LOOKS).textColor("onColor").textColor("offColor").textColor("disabledColor")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TOGGLE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiToggle, "UiToggle").boolean("on").enum("look", UI_TOGGLE_LOOK_CHOICES).textColor("onColor").textColor("offColor")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_SLIDER_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiSliderTheme, UI_SLIDER_THEME_RESOURCE_NAME).integer("trackColumns").textColor("fillColor").textColor("trackColor").textColor("thumbColor")
        .textColor("disabledColor").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_SLIDER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiSlider, "UiSlider").number("value").number("min").number("max").number("step").integer("decimals").boolean("dragEnabled")
        .textColor("fillColor").textColor("trackColor").textColor("thumbColor").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_NUMBER_FIELD_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiNumberField, "UiNumberField").number("value").number("min").number("max").number("step").integer("decimals").boolean("exact")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_VECTOR_FIELD_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiVectorField, "UiVectorField").integer("axes").number("x").number("y").number("z").number("w")
        .number("min").number("max", UNCAPPED_MAXIMUM).number("step").integer("decimals").boolean("exact").textLines("labels").string("unit")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_VECTOR_FIELD_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiVectorFieldState, "UiVectorFieldState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_VECTOR_FIELD_PART_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiVectorFieldPart, "UiVectorFieldPart").entity("field").integer("axis").enum("role", UI_VECTOR_FIELD_PART_ROLES)
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_VECTOR_FIELD_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiVectorFieldTheme, UI_VECTOR_FIELD_THEME_RESOURCE_NAME).textColor("xLabelColor").textColor("yLabelColor").textColor("zLabelColor")
        .textColor("wLabelColor").textColor("unitColor").textColor("disabledColor").textColor("fieldBackground").textColor("focusedFieldBackground")
        .number("labelGap").number("axisGap").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_COLOR_FIELD_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiColorField, "UiColorField").rgb("value").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_COLOR_FIELD_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiColorFieldState, "UiColorFieldState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_COLOR_PICKER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiColorPicker, "UiColorPicker").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_COLOR_PICKER_PART_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiColorPickerPart, "UiColorPickerPart").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_COLOR_FIELD_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiColorFieldTheme, UI_COLOR_FIELD_THEME_RESOURCE_NAME).number("swatchColumns").number("swatchGap").number("labelGap")
        .textColor("disabledForeground").textColor("popupBackground").enum("popupBorder", UI_BORDER_STYLES).textColor("popupBorderColor")
        .enum("partBorder", UI_BORDER_STYLES).textColor("partBorderColor").textColor("focusedPartBorderColor").number("squareColumns").number("squareRows")
        .number("stripColumns").number("partGap").textColor("hexForeground").textColor("hexBackground").textColor("focusedHexBackground")
        .rgb("markerDark").rgb("markerLight").boolean("showsHex").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_DROPDOWN_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiDropdownTheme, UI_DROPDOWN_THEME_RESOURCE_NAME).string("indicator").textColor("indicatorColor").textColor("popupBackground")
        .enum("popupBorder", UI_BORDER_STYLES).textColor("popupBorderColor").textColor("optionForeground").textColor("highlightBackground").textColor("highlightForeground")
        .number("optionPaddingX").integer("maxVisibleRows").textColor("disabledColor").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_DROPDOWN_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiDropdown, "UiDropdown").textLines("options").integer("selected").textColor("indicatorColor")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_DROPDOWN_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiDropdownState, "UiDropdownState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_POPUP_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiPopup, "UiPopup").entity("anchor").enum("placement", {...UI_POPUP_PLACEMENTS, ...UI_POPUP_SIDE_PLACEMENTS}).number("pointX").number("pointY")
        .entity("parentPopup").boolean("matchAnchorWidth").boolean("dismissOnOutsidePress").boolean("dismissOnEscape").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_MODAL_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiModalTheme, UI_MODAL_THEME_RESOURCE_NAME).textColor("backdrop").textColor("background").enum("border", UI_BORDER_STYLES).textColor("borderColor")
        .number("cornerRadius").number("paddingX").number("paddingY").number("gap").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_MODAL_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiModal, "UiModal").boolean("dismissOnEscape").boolean("dismissOnBackdropPress").boolean("backdropFromTheme").textColor("backdrop").textColor("background")
        .enum("border", UI_BUTTON_BORDERS).textColor("borderColor").nullableNumber("cornerRadius").nullableNumber("paddingX").nullableNumber("paddingY").nullableNumber("gap")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TOOLTIP_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiTooltipTheme, UI_TOOLTIP_THEME_RESOURCE_NAME).textColor("background").textColor("foreground").enum("border", UI_BORDER_STYLES)
        .textColor("borderColor").number("paddingX").number("paddingY").number("delaySeconds").number("maxWidth", UNCAPPED_SIZE)
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TOOLTIP_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTooltip, "UiTooltip").string("text").nullableNumber("delaySeconds").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_LIST_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiListTheme, UI_LIST_THEME_RESOURCE_NAME).textColor("rowForeground").textColor("rowBackground").textColor("hoveredRowBackground")
        .textColor("selectedRowForeground").textColor("selectedRowBackground").textColor("focusedSelectedRowForeground").textColor("focusedSelectedRowBackground")
        .textColor("cursorRowForeground").textColor("cursorRowBackground").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_LIST_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiList, "UiList").integer("rowCount").number("rowHeight").prefab("rowPrefab").integer("overscanRows")
        .enum("selection", UI_LIST_SELECTION_MODES).textColor("rowForeground").textColor("rowBackground").textColor("hoveredRowBackground")
        .textColor("selectedRowForeground").textColor("selectedRowBackground").textColor("focusedSelectedRowForeground").textColor("focusedSelectedRowBackground")
        .textColor("cursorRowForeground").textColor("cursorRowBackground").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_LIST_ROW_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiListRow, "UiListRow").entity("list").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_LIST_SPACER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiListSpacer, "UiListSpacer").entity("list").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_LIST_SELECTION_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiListSelection, "UiListSelection").list("selected", LIST_ROW_INDEX_FIELD).integer("anchor").integer("cursor")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_LIST_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiListState, "UiListState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TREE_VIEW_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTreeView, "UiTreeView").number("indentColumns").boolean("startCollapsed").string("search").boolean("renamable")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TREE_VIEW_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTreeViewState, "UiTreeViewState").list("toggledNumberKeys", {kind: "number"}).list("toggledStringKeys", {kind: "string", nullable: false})
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TREE_VIEW_ROW_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTreeViewRow, "UiTreeViewRow").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TREE_RENAME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTreeRename, "UiTreeRename").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TREE_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiTreeTheme, UI_TREE_THEME_RESOURCE_NAME).textColor("disclosureColor").textColor("dropOntoBackground").textColor("dropLineColor").textColor("renameBackground").number("disclosureColumns")
        .number("badgePaddingX").number("badgeMinWidth").number("badgeGap").number("badgeInsetY").number("badgeCornerRadius")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_MENU_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiMenu, "UiMenu").entity("owner").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_MENU_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiMenuState, "UiMenuState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_MENU_ROW_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiMenuRow, "UiMenuRow").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_MENU_BAR_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiMenuBar, "UiMenuBar").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_MENU_BAR_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiMenuBarState, "UiMenuBarState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_MENU_BAR_TITLE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiMenuBarTitle, "UiMenuBarTitle").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_MENU_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiMenuTheme, UI_MENU_THEME_RESOURCE_NAME).textColor("background").enum("border", UI_BORDER_STYLES).textColor("borderColor").number("cornerRadius")
        .textColor("foreground").textColor("highlightBackground").textColor("highlightForeground").textColor("disabledForeground").textColor("shortcutForeground")
        .textColor("separatorColor").string("checkGlyph").enum("checkIndent", UI_MENU_CHECK_INDENTS).enum("shortcutLayout", UI_MENU_SHORTCUT_LAYOUTS).number("shortcutGap")
        .string("submenuGlyph").string("separatorGlyph").number("paddingX").number("popupPaddingX").number("popupPaddingY").number("popupMinWidth").number("rowCornerRadius").number("rowPaddingY").number("separatorRows").number("separatorLineRows")
        .textColor("titleForeground").textColor("titleHoveredBackground").number("titlePaddingX").number("titlePaddingY").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_DRAGGABLE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiDraggable, "UiDraggable").string("kind").string("data").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_DROP_TARGET_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiDropTarget, "UiDropTarget").textLines("accepts").enum("zones", UI_DROP_ZONE_MODES).boolean("indicator").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_SPLIT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiSplit, "UiSplit").enum("axis", UI_DIRECTIONS).list("sizes", SPLIT_LENGTH_FIELD).list("minimums", SPLIT_LENGTH_FIELD)
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_SPLIT_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiSplitState, "UiSplitState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_SPLIT_HANDLE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiSplitHandle, "UiSplitHandle").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_SPLIT_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiSplitTheme, UI_SPLIT_THEME_RESOURCE_NAME).number("thickness").enum("look", UI_SPLITTER_LOOKS).textColor("color").textColor("draggedColor").string("rowGlyph").string("columnGlyph")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TABS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTabs, "UiTabs").textLines("titles").integer("active").boolean("closable").string("dragKind").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TABS_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTabsState, "UiTabsState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TABS_PART_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTabsPart, "UiTabsPart").entity("tabs").integer("index").enum("role", UI_TABS_PART_ROLES).category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TABS_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiTabsTheme, UI_TABS_THEME_RESOURCE_NAME).textColor("foreground").textColor("hoveredBackground").textColor("activeForeground")
        .textColor("activeBackground").textColor("stripBackground").textColor("focusedStripBackground").string("separatorGlyph").textColor("separatorColor")
        .string("closeGlyph").textColor("closeColor").textColor("activeUnderlineColor").number("activeUnderlineRows").textColor("stripBorderColor")
        .number("paddingX").number("closeGap").number("paddingY").number("stripPaddingX").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_DOCK_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiDock, "UiDock").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_DOCK_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiDockState, "UiDockState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_DOCK_PART_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiDockPart, "UiDockPart").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_DOCK_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiDockTheme, UI_DOCK_THEME_RESOURCE_NAME).enum("previewBorder", UI_BORDER_STYLES).textColor("previewColor").textColor("previewBackground")
        .number("rootEdgeBand").number("minimumWidth").number("minimumHeight").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_HIT_TEST_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiHitTest, "UiHitTest").enum("mode", UI_HIT_TEST_MODES).number("touchReachX").number("touchReachY").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_INTERACTABLE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiInteractable, "UiInteractable").boolean("click").boolean("press").boolean("wheel").boolean("drag")
        .boolean("keys").boolean("disabled").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiState, "UiState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_FOCUSABLE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiFocusable, "UiFocusable").integer("tabIndex").boolean("focusOnClick").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_FOCUS_SCOPE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiFocusScope, "UiFocusScope").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_SHORTCUT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiShortcut, "UiShortcut").string("chord").string("name").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TEXT_FIELD_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTextField, "UiTextField").string("text").string("placeholder").integer("maxLength").boolean("selectOnFocus")
        .textColor("foreground").textColor("placeholderColor").textColor("selectionBackground").textColor("caretColor")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TEXT_FIELD_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTextFieldState, "UiTextFieldState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_DISPLAY_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiDisplaySettings, "UiDisplaySettings").number("scale").enum("glyphSource", UI_GLYPH_SOURCES).category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_FOLDOUT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiFoldout, "UiFoldout").boolean("open").string("label").entity("trailing").textColor("titleForeground").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_FOLDOUT_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiFoldoutState, "UiFoldoutState").list("hiddenBody", HIDDEN_BODY_ENTITY_FIELD).category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_FOLDOUT_PART_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiFoldoutPart, "UiFoldoutPart").entity("foldout").enum("role", UI_FOLDOUT_PART_ROLES).category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_FOLDOUT_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiFoldoutTheme, UI_FOLDOUT_THEME_RESOURCE_NAME).string("openGlyph").string("closedGlyph").number("glyphGap").number("trailingGap").number("headerPaddingLeft").number("headerPaddingRight").number("headerPaddingY")
        .textColor("titleForeground").textColor("headerBackground").textColor("hoveredHeaderBackground").textColor("focusedHeaderBackground")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_PICKER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiPicker, "UiPicker").list("items", pickerItemFieldType()).string("placeholder").integer("chosen").integer("highlighted")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_PICKER_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiPickerState, "UiPickerState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_BIND_BUTTON_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiBindButton, "UiBindButton").string("prompt").string("unknownPadPrompt").boolean("takesKeys").boolean("takesGamepad").boolean("escapeCancels")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_BIND_BUTTON_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiBindButtonState, "UiBindButtonState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_PICKER_LIST_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiPickerList, "UiPickerList").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_PICKER_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiPickerTheme, UI_PICKER_THEME_RESOURCE_NAME).textColor("popupBackground").enum("popupBorder", UI_BORDER_STYLES).textColor("popupBorderColor")
        .textColor("searchBackground").textColor("highlightBackground").textColor("highlightForeground").textColor("emptyForeground").textColor("disabledForeground").string("emptyText")
        .string("groupSeparator").string("detailSeparator").number("minWidth").number("maxWidth").integer("maxVisibleRows").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};
