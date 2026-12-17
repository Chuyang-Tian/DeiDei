// Keep WebAssembly startup, state serialization and all Python calls off the UI thread.
let invoke;
async function initialize() {
    importScripts('pyodide.js');
    const py = await loadPyodide({indexURL: new URL('.', self.location.href).href});
    const archive = await fetch('game.zip');
    if (!archive.ok) throw new Error('Missing rules');
    py.unpackArchive(await archive.arrayBuffer(), 'zip');
    py.runPython(`import sys, json
sys.path[:0] = ['core', 'runtime']
from deidei_runtime.worker import Worker
worker = Worker()
def process_request(raw):
    return json.dumps(worker.handle(json.loads(raw)), ensure_ascii=False)`);
    return py.globals.get('process_request');
}

self.onmessage = async ({data: request}) => {
    try {
        invoke ??= initialize();
        const run = await invoke;
        const reply = JSON.parse(run(JSON.stringify(request)));
        self.postMessage(reply.ok
            ? {id: request.id, ok: true, data: reply.data}
            : {id: request.id, ok: false, error: reply.error.code});
    } catch (error) {
        console.error('Offline engine failed', error);
        self.postMessage({fatal: true});
    }
};
