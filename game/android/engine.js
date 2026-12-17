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
from strategy import GAMES
worker = Worker()
def process_request(raw):
    request = json.loads(raw)
    level = request.pop('soloLevel', 1)
    if request.get('op') == 'start_solo':
        worker.solo_factory = GAMES.get(level, GAMES[1])
    return json.dumps(worker.handle(request), ensure_ascii=False)`);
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
