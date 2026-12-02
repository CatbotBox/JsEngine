import {Resource} from "@jsengine/engine/core";
import {ConsoleViewState} from "../../model/consoleViewState";
import {MappedConsoleStacks} from "../../model/mappedConsoleStacks";
import type {ConsoleListLine} from "./consoleLines";

const NO_LINES: readonly ConsoleListLine[] = [];

export class EditorAppConsolePanel extends Resource {
    public readonly view = new ConsoleViewState();
    public readonly stacks = new MappedConsoleStacks();
    public lines: readonly ConsoleListLine[] = NO_LINES;
    public linesVersion = 0;
}
