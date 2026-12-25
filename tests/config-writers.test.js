'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', 'config-writers.js')).href);

test('setArg replaces in place, appends when absent, and writes $& literally', async () => {
    const { setArg, readArg } = await load();
    assert.strictEqual(setArg('-name "Old" -port 2456', '-name ', '$& New', { quoted: true }), '-name "$& New" -port 2456');
    assert.strictEqual(setArg('-port 2456', '-world ', 'Midgard', { quoted: true }), '-port 2456 -world "Midgard"');
    assert.strictEqual(setArg('', '-port ', 2466), '-port 2466');
    assert.strictEqual(readArg('-name "Old" -port 2456', '-name '), 'Old');
    assert.strictEqual(readArg('-port 2456', '-name '), null);
});

test('Palworld: only the given settings change', async () => {
    const { setPalworldOptions } = await load();
    const before = '[/Script/Pal.PalGameWorldSettings]\r\nOptionSettings=(ExpRate=2.500000,ServerName="Old, (one)",CrossplayPlatforms=(Steam,Xbox),ServerPlayerMaxNum=32,RESTAPIEnabled=False)\r\n';
    const after = setPalworldOptions(before, { ServerName: 'New $&', ServerPlayerMaxNum: 8, RESTAPIEnabled: 'True' }, ['ServerName']);
    assert.strictEqual(after, before.replace('"Old, (one)"', () => '"New $&"').replace('MaxNum=32', 'MaxNum=8').replace('Enabled=False', 'Enabled=True'));
});

test('Palworld: a missing setting is added, a file without the settings line gives null', async () => {
    const { setPalworldOptions, readPalworldOption } = await load();
    const added = setPalworldOptions('OptionSettings=(ExpRate=1.000000)\n', { AdminPassword: 'abc' }, ['AdminPassword']);
    assert.strictEqual(added, 'OptionSettings=(ExpRate=1.000000,AdminPassword="abc")\n');
    assert.strictEqual(readPalworldOption(added, 'AdminPassword'), 'abc');
    assert.strictEqual(readPalworldOption(added, 'ServerName'), null);
    assert.strictEqual(setPalworldOptions('; sample only', { ServerName: 'x' }, ['ServerName']), null);
});

test('key=value: the line changes, the rest stays, a missing key is added', async () => {
    const { setLine, readLine } = await load();
    const before = '#c\r\nmotd=old\r\nmax-players=20\r\n';
    assert.strictEqual(setLine(before, 'max-players', 8), '#c\r\nmotd=old\r\nmax-players=8\r\n');
    assert.strictEqual(setLine(before, 'motd', '$& x'), before.replace('old', () => '$& x'));
    assert.strictEqual(setLine('a=1\r\n', 'b', 2), 'a=1\r\nb=2\r\n');
    assert.strictEqual(setLine('', 'b', 2), 'b=2\n');
    assert.strictEqual(setLine('Password=\n', 'Password', 'x'), 'Password=x\n');
    assert.strictEqual(readLine(before, 'motd'), 'old');
    assert.strictEqual(readLine(before, 'none'), null);
});

test('Source cfg: the quoted value changes and comments survive', async () => {
    const { setCfg, readCfg } = await load();
    const before = '// my server\r\nhostname "Old" // shown\r\nsv_cheats 0\r\n';
    assert.strictEqual(setCfg(before, 'hostname', 'New'), '// my server\r\nhostname "New" // shown\r\nsv_cheats 0\r\n');
    assert.strictEqual(setCfg(before, 'rcon_password', 'abc'), `${before}rcon_password "abc"\r\n`);
    assert.strictEqual(readCfg(before, 'hostname'), 'Old');
    assert.strictEqual(readCfg(before, 'sv_cheats'), '0');
});

test('ini: a key changes only inside its own section', async () => {
    const { setIni, readIni } = await load();
    const before = '[A]\r\nPort=1\r\n\r\n[B]\r\nPort=2\r\n';
    assert.strictEqual(setIni(before, 'B', 'Port', 9), '[A]\r\nPort=1\r\n\r\n[B]\r\nPort=9\r\n');
    assert.strictEqual(setIni(before, 'A', 'Name', 'x'), '[A]\r\nName=x\r\nPort=1\r\n\r\n[B]\r\nPort=2\r\n');
    assert.strictEqual(setIni(before, 'C', 'Name', 'x'), `${before}[C]\r\nName=x\r\n`);
    assert.strictEqual(setIni('', '/Script/Engine.GameSession', 'MaxPlayers', 40), '[/Script/Engine.GameSession]\nMaxPlayers=40\n');
    assert.strictEqual(readIni(before, 'B', 'Port'), '2');
    assert.strictEqual(readIni(before, 'B', 'Name'), null);
});

test('XML: properties and tags are escaped and added when missing', async () => {
    const { setXmlProperty, readXmlProperty, setXmlTag, readXmlTag } = await load();
    const props = '<ServerSettings>\r\n\t<property name="ServerName"\t\tvalue="Old"/>\t<!-- n -->\r\n</ServerSettings>\r\n';
    const named = setXmlProperty(props, 'ServerName', 'Tom & "Jerry" <1>');
    assert.ok(named.includes('value="Tom &amp; &quot;Jerry&quot; &lt;1&gt;"/>\t<!-- n -->'));
    assert.strictEqual(readXmlProperty(named, 'ServerName'), 'Tom & "Jerry" <1>');
    assert.ok(setXmlProperty(props, 'TelnetPort', 8091).includes('<property name="TelnetPort" value="8091"/>\r\n</ServerSettings>'));
    const tags = '<Root>\r\n  <ServerName>Old</ServerName>\r\n  <Hash />\r\n</Root>';
    assert.strictEqual(setXmlTag(tags, 'ServerName', 'A&B'), tags.replace('>Old<', '>A&amp;B<'));
    assert.strictEqual(setXmlTag(tags, 'Hash', 'h'), tags.replace('<Hash />', '<Hash>h</Hash>'));
    assert.ok(setXmlTag(tags, 'New', 1).endsWith('  <New>1</New>\r\n</Root>'));
    assert.strictEqual(readXmlTag(tags, 'ServerName'), 'Old');
    assert.strictEqual(readXmlTag(tags, 'Hash'), null);
});

test('JSON: only the changed values differ, and a file marker is accepted', async () => {
    const { setJson } = await load();
    const after = setJson('\uFEFF{\r\n\t"a": 1,\r\n\t"b": { "c": [1] }\r\n}\r\n', data => { data.a = 2; });
    assert.deepStrictEqual(JSON.parse(after), { a: 2, b: { c: [1] } });
    assert.ok(after.includes('\r\n\t"a": 2'));
    assert.throws(() => setJson('{ broken', () => {}), /could not be read/);
});

test('XML: a commented-out line is left alone', async () => {
    const { setXmlProperty, readXmlProperty, setXmlTag, readXmlTag } = await load();
    const props = '<S>\n<!-- <property name="A" value="x"/> -->\n</S>\n';
    assert.strictEqual(readXmlProperty(props, 'A'), null);
    assert.strictEqual(setXmlProperty(props, 'A', 1), props.replace('</S>', '\t<property name="A" value="1"/>\n</S>'));
    const tags = '<R>\n<!-- <Name>x</Name> -->\n<Name>y</Name>\n</R>\n';
    assert.strictEqual(readXmlTag(tags, 'Name'), 'y');
    assert.strictEqual(setXmlTag(tags, 'Name', 'z'), tags.replace('<Name>y', '<Name>z'));
});
