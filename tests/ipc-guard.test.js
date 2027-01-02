'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { EventEmitter } = require('node:events');
const { guardIpc } = require('../src/system/ipc-guard');

const page = path.join(__dirname, '..', 'public', 'index.html');
const url = pathToFileURL(page).href;
const from = (frame) => ({ sender: {}, senderFrame: frame });

function guarded() {
    const handlers = {};
    const ipcMain = new EventEmitter();
    ipcMain.handle = (channel, listener) => { handlers[channel] = listener; };
    guardIpc(ipcMain, page);
    return { ipcMain, handlers };
}

test('only RSM\'s own page can call the main process', () => {
    const { ipcMain, handlers } = guarded();
    const calls = [];
    ipcMain.on('go', (_event, value) => calls.push(value));
    ipcMain.handle('ask', (_event, value) => value);

    ipcMain.emit('go', from({ url, parent: null }), 'own page');
    ipcMain.emit('go', from({ url: `${url}#settings`, parent: null }), 'own page with hash');
    ipcMain.emit('go', from({ url: 'https://example.com/', parent: null }), 'web page');
    ipcMain.emit('go', from({ url: 'about:blank', parent: null }), 'blank');
    ipcMain.emit('go', from({ url, parent: {} }), 'inner frame');
    ipcMain.emit('go', from(null), 'gone');
    assert.deepStrictEqual(calls, ['own page', 'own page with hash']);

    assert.strictEqual(handlers.ask(from({ url, parent: null }), 7), 7);
    assert.throws(() => handlers.ask(from({ url: 'https://example.com/', parent: null }), 7), /Refused/);
});

test('messages RSM raises itself still arrive', () => {
    const { ipcMain } = guarded();
    let got = 0;
    ipcMain.on('start-server', () => { got += 1; });
    ipcMain.emit('start-server', { reply() {} }, {});
    assert.strictEqual(got, 1);
});
