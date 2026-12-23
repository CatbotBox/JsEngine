import {commandBufferOf} from "@jsengine/engine/core";
import type {Component, Entity} from "@jsengine/engine/core";
import type {DecodedImage} from "@jsengine/engine/assets";
import {UiImage, UiRect, UiSize, UiTooltip} from "@jsengine/engine/ui";
import type {EditorComponentDescription} from "../../editorProtocol";
import type {OutlineGroup, OutlineSymbol} from "../../model/codeOutline";
import {LOADING_CONTENTS, readFileContents, tooLargeToShow} from "../../model/fileContents";
import type {FileContents} from "../../model/fileContents";
import {ProjectFileReadings} from "../../model/projectFileReadings";
import {columnLayout, fillWidth, rowLayout, textOf} from "./dialogTree";
import {addFileFactRows} from "./fileFactRows";
import type {FileSection, FileSectionBuild} from "./fileSection";
import {widgetOf} from "./inspectorDrawer";
import {thumbnailBoxOf, thumbnailSpriteOf} from "./projectItemLook";
import {systemsLookOf} from "./systemsLook";
import {destroyUiTrees} from "./uiTrees";
import {UiTreeBuilder} from "./uiTreeBuilder";

const IMAGE_ROWS = 14;
const NO_PARTS: readonly Entity[] = [];
const NOT_REGISTERED_TEXT = "not registered";
const ELLIPSIS = "ellipsis";
const NO_TOOLTIP: readonly Component[] = [];

class ContentsFileSection implements FileSection {
    private readonly container: Entity;
    private readonly readings: ProjectFileReadings<FileContents>;
    private readonly tooLargeOrNone: FileContents | undefined;
    private shownContents: FileContents | undefined;
    private shownSchemas: ReadonlyMap<string, EditorComponentDescription> | undefined;
    private parts: readonly Entity[] = NO_PARTS;
    private picture: Entity | undefined;

    public constructor(private readonly build: FileSectionBuild) {
        const {tree, workspace, parent, path, world, sizeBytes} = build;
        this.container = tree.add(parent, "contents", [columnLayout(systemsLookOf(world).inspectorRowGap), fillWidth()]);
        this.readings = new ProjectFileReadings(() => workspace.session.files, readFileContents, LOADING_CONTENTS);
        this.tooLargeOrNone = tooLargeToShow(path, sizeBytes);
    }

    public handle(): void {
    }

    public refresh(): void {
        const {world, workspace, path} = this.build;
        if (!world.entityManager.exists(this.container)) return;
        const contents = this.tooLargeOrNone ?? this.readings.reading(path);
        if (contents !== this.shownContents || workspace.schemas !== this.shownSchemas) this.show(contents);
        if (contents.kind === "image") this.fitPicture(contents.image);
    }

    public dispose(): void {
        this.readings.dispose();
    }

    private show(contents: FileContents): void {
        const {world, workspace} = this.build;
        this.shownContents = contents;
        this.shownSchemas = workspace.schemas;
        destroyUiTrees(world, commandBufferOf(world), this.parts);
        this.picture = undefined;
        const tree = new UiTreeBuilder(world, "fileInspector");
        this.add(tree, contents);
        this.parts = tree.childrenOf(this.container);
        tree.finishReplacingChildrenOf(this.container);
    }

    private add(tree: UiTreeBuilder, contents: FileContents): void {
        const {world, look} = this.build, {container} = this;
        switch (contents.kind) {
            case "nothing":
                return;
            case "message":
                tree.add(container, "contentsMessage", [Object.assign(textOf(contents.text, look.note), {wrap: "word"}), fillWidth()]);
                return;
            case "facts":
                addFileFactRows(tree, container, contents.facts, look, systemsLookOf(world));
                return;
            case "image": {
                const {image} = contents;
                addFileFactRows(tree, container, [["Dimensions", `${image.width} × ${image.height}`]], look, systemsLookOf(world));
                this.picture = tree.add(container, "picture", [Object.assign(new UiImage(), {image: thumbnailSpriteOf(image), fit: "stretch"}), new UiSize()]);
                return;
            }
            case "outline":
                for (const group of contents.groups) this.addOutlineGroup(tree, group);
                return;
            case "excerpt":
                contents.lines.forEach((line, index) => tree.add(container, `excerpt${index}`, [Object.assign(textOf(line, look.text), {overflow: ELLIPSIS}), fillWidth()]));
                return;
        }
    }

    private fitPicture(image: DecodedImage): void {
        const {world} = this.build;
        const available = widgetOf(world, this.container, UiRect), size = this.picture === undefined ? undefined : widgetOf(world, this.picture, UiSize);
        if (available === undefined || size === undefined || available.width === 0) return;
        const box = thumbnailBoxOf(image, {width: available.width, height: IMAGE_ROWS});
        if (size.widthMode === "fixed" && size.width === box.width && size.height === box.height) return;
        Object.assign(size, {widthMode: "fixed", width: box.width, heightMode: "fixed", height: box.height});
    }

    private addOutlineGroup(tree: UiTreeBuilder, {kind, title, symbols}: OutlineGroup): void {
        const {world, look} = this.build, spacing = systemsLookOf(world);
        tree.add(this.container, `outline-${kind}`, [textOf(spacing.sectionTitleText(`${title} (${symbols.length})`), look.note)]);
        for (const symbol of symbols) this.addSymbol(tree, `outline-${kind}-${symbol.name}`, symbol);
    }

    private addSymbol(tree: UiTreeBuilder, name: string, {kind, name: symbolName, typeName, line}: OutlineSymbol): void {
        const {world, look, workspace} = this.build, spacing = systemsLookOf(world);
        const row = tree.add(this.container, name, [rowLayout(spacing.inspectorColumnGap), fillWidth()]);
        const description = tree.add(row, `${name}-description`, [rowLayout(spacing.inspectorColumnGap), fillWidth()]);
        tree.add(description, `${name}-name`, [Object.assign(textOf(symbolName, look.text), {overflow: ELLIPSIS})]);
        if (typeName !== undefined && typeName !== symbolName) tree.add(description, `${name}-type`, [textOf(`"${typeName}"`, look.note)]);
        if (kind === "component" && typeName !== undefined) {
            const schema = workspace.schemas.get(typeName);
            tree.add(description, `${name}-category`, [textOf(schema?.category ?? NOT_REGISTERED_TEXT, schema === undefined ? look.note : spacing.linkColor), ...this.registrationTooltip(typeName, schema)]);
        }
        tree.add(row, `${name}-line`, [textOf(`:${line}`, look.note)]);
    }

    private registrationTooltip(typeName: string, schema: EditorComponentDescription | undefined): readonly Component[] {
        if (schema === undefined) return [Object.assign(new UiTooltip(), {text: `${typeName} is not registered in the running project`})];
        return schema.inferred ? [Object.assign(new UiTooltip(), {text: `${typeName} is inferred and not saved`})] : NO_TOOLTIP;
    }
}

export function contentsFileSection(build: FileSectionBuild): FileSection {
    return new ContentsFileSection(build);
}
