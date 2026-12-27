type MessageListener = (event: {readonly data: unknown}) => void;

const parentPort = {
    postMessage: (message: unknown): void => void process.send!(message),
    on: (_event: "message", listener: MessageListener): void => void process.on("message", data => listener({data})),
};

Object.assign(process, {parentPort});
