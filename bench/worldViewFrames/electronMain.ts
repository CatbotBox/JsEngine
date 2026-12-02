import {app, BrowserWindow} from "electron";

const URL_ARGUMENT_PREFIX = "--url=";
const WINDOW_WIDTH_PX = 1280;
const WINDOW_HEIGHT_PX = 760;

function pageUrl(): string {
    const argument = process.argv.find(value => value.startsWith(URL_ARGUMENT_PREFIX));
    if (argument === undefined) throw new Error(`pass the bench page as ${URL_ARGUMENT_PREFIX}<url>`);
    return argument.slice(URL_ARGUMENT_PREFIX.length);
}

app.whenReady().then(() => {
    const window = new BrowserWindow({width: WINDOW_WIDTH_PX, height: WINDOW_HEIGHT_PX, title: "world view frames bench", webPreferences: {backgroundThrottling: false}});
    void window.loadURL(pageUrl());
});

app.on("window-all-closed", () => app.quit());
