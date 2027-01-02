import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {EXIT_SUCCESS} from "../cliArguments";
import {runCli} from "../cli";
import {usageErrorOf} from "../testing/cliFailures";
import {PrintedOutput} from "../testing/printedOutput";
import {helpCommand, overviewText} from "./help";
import {COMMAND_HELP} from "./helpTexts";

const MAX_OVERVIEW_CHARACTERS = 2500;
const MAX_COMMAND_CHARACTERS = 2500;

let printed: PrintedOutput;

describe("jsengine help", () => {
    beforeEach(() => {
        printed = new PrintedOutput();
    });

    afterEach(() => {
        printed.restore();
    });

    test("the overview names every command in one line each and stays short", () => {
        const lines = overviewText().split("\n");
        for (const name of Object.keys(COMMAND_HELP)) expect([name, lines.filter(line => line.startsWith(`  ${name} `)).length]).toEqual([name, 1]);
        expect(overviewText().length).toBeLessThan(MAX_OVERVIEW_CHARACTERS);
    });

    test("one command's help starts with its name and stays short", () => {
        for (const [name, {text}] of Object.entries(COMMAND_HELP)) {
            expect([name, text.startsWith(`jsengine ${name}`)]).toEqual([name, true]);
            expect(text.length).toBeLessThan(MAX_COMMAND_CHARACTERS);
        }
    });

    test("help <command> and <command> --help print that command alone", async () => {
        expect(await helpCommand(["data"])).toBe(EXIT_SUCCESS);
        const shown = printed.lines();
        printed.clear();
        expect(await runCli(["data", "set", "--help"])).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual(shown);
        expect(shown).toEqual(COMMAND_HELP.data.text.split("\n"));
    });

    test("an unknown command names the close one", async () => {
        expect(await usageErrorOf(helpCommand(["inspct"]))).toBe(`there is no command "inspct"; did you mean inspect?; jsengine help lists them`);
    });
});
