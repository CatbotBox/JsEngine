import {describe, expect, test} from "../../engine/testing/harness";
import {inputMapFieldsBindGamepad} from "../../engine/input/inputMapFieldsBindGamepad";
import {ENGINE_CATALOG, ENGINE_CODE_EXPORTS, ENGINE_SYSTEM_LISTS} from "./engineCatalog";

describe("engine system lists", () => {
    test("the lists in order: physics (any collider or PhysicsBody), capsule colliders (CapsuleCollider), rigid bodies (PhysicsBody), angular motion (AngularVelocity), then the UI lists from engine/ui: UI input brought by any interactive UI component, the scroll layout systems by a scroll region or a widget that makes one, the button system by a button-based widget, the popup systems by a popup or a widget that opens one, the modal, tooltip, list and tree view systems by their components, the list systems also by a tree view, the drag-and-drop systems by a draggable, a drop target or a tree view, the tooltip systems also by a menu, the number field systems also by a vector field, the button and popup systems also by a colour field, the split, tabs and drag-and-drop systems also by a dock, and each widget's systems by its own component, then the sprite and text animation lists, then audio (any audio component or AudioMixer), then each tween's systems by its own component, then gamepads (GamepadSettings, GamepadLayouts, code naming Gamepads, or an InputMap binding a pad), then networking (NetworkConnection, NetworkSettings, Ghost, GhostOwner, ActionInput, or code naming NetworkClient, NetworkServer, ActionInput or GhostOwner)", () => {
        expect(ENGINE_SYSTEM_LISTS).toEqual([
            {source: {entryPoint: "engine/physics", name: "PHYSICS_SYSTEMS"}, broughtBy: ["SphereCollider", "AABBCollider", "BoxCollider", "CapsuleCollider", "PhysicsBody"]},
            {source: {entryPoint: "engine/physics", name: "CAPSULE_COLLIDER_SYSTEMS"}, broughtBy: ["CapsuleCollider"]},
            {source: {entryPoint: "engine/physics", name: "RIGID_BODY_SYSTEMS"}, broughtBy: ["PhysicsBody"]},
            {source: {entryPoint: "engine/motion", name: "ANGULAR_MOTION_SYSTEMS"}, broughtBy: ["AngularVelocity"]},
            {
                source: {entryPoint: "engine/ui", name: "UI_INPUT_SYSTEMS"},
                broughtBy: [
                    "UiInteractable", "UiButton", "UiToggle", "UiSlider", "UiScroll", "UiFocusable", "UiFocusScope", "UiShortcut", "UiTextField", "UiNumberField", "UiVectorField", "UiColorField", "UiDropdown",
                    "UiPopup", "UiModal", "UiTooltip", "UiHitTest", "UiList", "UiTreeView", "UiDraggable", "UiDropTarget", "UiMenu", "UiMenuBar", "UiSplit", "UiTabs", "UiDock", "UiBlocksGameInput",
                ],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_SCROLL_LAYOUT_SYSTEMS"},
                broughtBy: ["UiScroll", "UiDropdown", "UiList", "UiTreeView", "UiTabs", "UiDock"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_BUTTON_SYSTEMS"},
                broughtBy: ["UiButton", "UiToggle", "UiSlider", "UiDropdown", "UiColorField"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_TOGGLE_SYSTEMS"},
                broughtBy: ["UiToggle"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_SLIDER_SYSTEMS"},
                broughtBy: ["UiSlider"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_NUMBER_FIELD_SYSTEMS"},
                broughtBy: ["UiNumberField", "UiVectorField"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_VECTOR_FIELD_SYSTEMS"},
                broughtBy: ["UiVectorField"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_POPUP_SYSTEMS"},
                broughtBy: ["UiPopup", "UiDropdown", "UiTooltip", "UiMenu", "UiMenuBar", "UiColorField"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_COLOR_FIELD_SYSTEMS"},
                broughtBy: ["UiColorField"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_DROPDOWN_SYSTEMS"},
                broughtBy: ["UiDropdown"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_MODAL_SYSTEMS"},
                broughtBy: ["UiModal"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_TOOLTIP_SYSTEMS"},
                broughtBy: ["UiTooltip", "UiMenu", "UiMenuBar"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_LIST_SYSTEMS"},
                broughtBy: ["UiList", "UiTreeView"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_TREE_VIEW_SYSTEMS"},
                broughtBy: ["UiTreeView"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_DRAG_DROP_SYSTEMS"},
                broughtBy: ["UiDraggable", "UiDropTarget", "UiTreeView", "UiDock"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_MENU_SYSTEMS"},
                broughtBy: ["UiMenu", "UiMenuBar"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_SPLIT_SYSTEMS"},
                broughtBy: ["UiSplit", "UiDock"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_TABS_SYSTEMS"},
                broughtBy: ["UiTabs", "UiDock"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_DOCK_SYSTEMS"},
                broughtBy: ["UiDock"],
            },
            {source: {entryPoint: "engine/animation", name: "SPRITE_ANIMATION_SYSTEMS"}, broughtBy: ["SpriteAnimator"]},
            {source: {entryPoint: "engine/animation", name: "TEXT_SPRITE_ANIMATION_SYSTEMS"}, broughtBy: ["TextSpriteAnimator"]},
            {source: {entryPoint: "engine/audio", name: "AUDIO_SYSTEMS"}, broughtBy: ["AudioSource", "AudioOneShot", "AudioListener", "AudioMixer"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_POSITION_SYSTEMS"}, broughtBy: ["TweenPosition"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_SCALE_SYSTEMS"}, broughtBy: ["TweenScale"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_ROTATION_SYSTEMS"}, broughtBy: ["TweenRotation"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_SPRITE_TINT_SYSTEMS"}, broughtBy: ["TweenSpriteTint"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_SPRITE_OPACITY_SYSTEMS"}, broughtBy: ["TweenSpriteOpacity"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_UI_OFFSET_SYSTEMS"}, broughtBy: ["TweenUiOffset"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_UI_IMAGE_OPACITY_SYSTEMS"}, broughtBy: ["TweenUiImageOpacity"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_UI_IMAGE_TINT_SYSTEMS"}, broughtBy: ["TweenUiImageTint"]},
            {
                source: {entryPoint: "engine/input", name: "GAMEPAD_SYSTEMS"},
                broughtBy: ["GamepadSettings", "GamepadLayouts"],
                broughtByClasses: ["Gamepads"],
                broughtByData: [{typeName: "InputMap", matches: inputMapFieldsBindGamepad}],
            },
            {
                source: {entryPoint: "engine/network", name: "NETWORK_SYSTEMS"},
                broughtBy: ["NetworkConnection", "NetworkSettings", "Ghost", "GhostOwner", "ActionInput"],
                broughtByClasses: ["NetworkClient", "NetworkServer", "ActionInput", "GhostOwner"],
            },
        ]);
        const gamepadRules = ENGINE_SYSTEM_LISTS.find(list => list.source.name === "GAMEPAD_SYSTEMS")?.broughtByData ?? [];
        expect(gamepadRules.map(rule => rule.typeName)).toEqual(["InputMap"]);
        expect(gamepadRules[0].matches).toBe(inputMapFieldsBindGamepad);
    });

    test("opening a context menu from code brings the menu component", () => {
        expect(ENGINE_CODE_EXPORTS).toEqual([{source: {entryPoint: "engine/ui", name: "openUiContextMenu"}, brings: "UiMenu"}]);
    });

    test("every name that brings a system list is an engine component or resource the project's code can name", () => {
        const types = new Set(ENGINE_CATALOG.filter(schema => (schema.role === "component" || schema.role === "resource") && schema.namedByCode).map(schema => schema.name));
        expect(ENGINE_SYSTEM_LISTS.flatMap(list => list.broughtBy).filter(name => !types.has(name))).toEqual([]);
        expect(ENGINE_SYSTEM_LISTS.flatMap(list => list.broughtByData ?? []).map(rule => rule.typeName).filter(name => !types.has(name))).toEqual([]);
    });
});
