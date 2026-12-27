'use strict';

// The parts every game needs before it counts as added. The steps are in
// docs/contributing/new-game.md.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');
const read = file => (fs.existsSync(path.join(root, file)) ? fs.readFileSync(path.join(root, file), 'utf8') : '');

const CHECKS = ['Install', 'Start', 'Stop', 'Restart', 'Commands', 'Save', 'Backup and restore',
    'Two servers at once', 'Player list', 'Player actions', 'Inventory', 'Joining'];
const MARKS = ['Tested', 'Untested', 'Not available', 'Needs account'];

// Added before the standard. Take a game off a list once it has the part; never add one.
const NO_PICTURE_YET = [];
const OLDER_GUIDES = ['7-days-to-die', 'abiotic-factor', 'ark-survival-ascended', 'ark', 'arma-reforger',
    'conan-exiles', 'core-keeper', 'counter-strike-2', 'dont-starve-together', 'enshrouded', 'garrys-mod',
    'icarus', 'left-4-dead-2', 'minecraft', 'palworld', 'project-zomboid', 'rust', 'satisfactory',
    'sons-of-the-forest', 'soulmask', 'space-engineers', 'squad', 'team-fortress-2', 'terraria',
    'tmodloader', 'unturned', 'v-rising', 'valheim'];
// The one guide whose file name is not the game's key.
const GUIDE_NAMES = { ark: 'ark-survival' };

const readBytes = file => (fs.existsSync(path.join(root, file)) ? fs.readFileSync(path.join(root, file)) : null);

function jpgSize(file) {
    // Each block says its own length; the "start of frame" block holds the size.
    for (let at = 2; at + 9 < file.length; at += 2 + file.readUInt16BE(at + 2)) {
        const marker = file[at + 1];
        if (marker >= 0xC0 && marker <= 0xC3) return [file.readUInt16BE(at + 7), file.readUInt16BE(at + 5)];
    }
    return [0, 0];
}

// What is wrong with a game's picture, or null. The same rules are in new-game.md.
function pictureProblem(name, file) {
    const type = path.extname(name).toLowerCase();
    if (type === '.svg') {
        if (file.length > 50 * 1024) return 'an SVG must be under 50 KB';
        const text = file.toString('utf8');
        if (/<(image|script|foreignObject)\b/i.test(text)) return 'an SVG must be a drawing only, with no pictures or scripts inside';
        const box = text.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/);
        return box && box[1] === box[2] ? null : 'an SVG needs a square viewBox';
    }
    if (type !== '.png' && type !== '.jpg') return 'the picture must be a PNG, JPG or SVG';
    if (file.length > 200 * 1024) return 'a PNG or JPG must be under 200 KB';
    const [width, height] = type === '.jpg' ? jpgSize(file)
        : file.length >= 24 ? [file.readUInt32BE(16), file.readUInt32BE(20)] : [0, 0];
    return width === 256 && height === 256 ? null : 'a PNG or JPG must be 256 by 256';
}

function pictureGaps(key, config, readPicture = readBytes) {
    const icon = String(config.meta.icon);
    const file = /^logos\/\w+\.\w+$/.test(icon) ? readPicture(`public/${icon}`) : null;
    if (!file || !file.length) return ['press image in public/logos'];
    const problem = pictureProblem(icon, file);
    return problem ? [problem] : [];
}

function guideGaps(key, config, readFile = read) {
    const name = `${GUIDE_NAMES[key] || key}.md`;
    const guide = readFile(`docs/servers/${name}`);
    if (!guide) return [`guide docs/servers/${name}`];
    const gaps = [];
    const picture = `assets/images/games/${path.basename(String(config.meta.icon))}`;
    if (!guide.includes(picture) || !readFile(`docs/${picture}`)) gaps.push('press image on the guide');
    if (!readFile('docs/servers/index.md').includes(`(${name})`)) gaps.push('row in the guide index');
    if (!readFile('mkdocs.yml').includes(`servers/${name}`)) gaps.push('entry in mkdocs.yml');
    for (const check of CHECKS) {
        const row = new RegExp(`^\\s*\\|\\s*${check}\\s*\\|\\s*(${MARKS.join('|')})\\s*\\|`, 'm');
        if (!row.test(guide)) gaps.push(`tested mark for "${check}"`);
    }
    return gaps;
}

const png = (width, height, bytes = 1000) => {
    const file = Buffer.alloc(bytes);
    file.write('\x89PNG\r\n\x1a\n', 0, 'latin1');
    file.writeUInt32BE(width, 16);
    file.writeUInt32BE(height, 20);
    return file;
};
const jpg = (width, height) => Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0,
    0xFF, 0xC0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0]);
const svg = body => Buffer.from(body);

test('a picture of the right size and shape is accepted in each format', () => {
    assert.strictEqual(pictureProblem('a.png', png(256, 256)), null);
    assert.strictEqual(pictureProblem('a.jpg', jpg(256, 256)), null);
    assert.strictEqual(pictureProblem('a.svg', svg('<svg viewBox="0 0 64 64"><path d="M0 0"/></svg>')), null);
});

test('a picture that would look odd or weigh too much is refused', () => {
    assert.match(pictureProblem('a.png', png(460, 460)), /256 by 256/);
    assert.match(pictureProblem('a.jpg', jpg(256, 144)), /256 by 256/);
    assert.match(pictureProblem('a.png', png(256, 256, 300 * 1024)), /200 KB/);
    assert.match(pictureProblem('a.svg', svg('<svg viewBox="0 0 64 32"></svg>')), /square viewBox/);
    assert.match(pictureProblem('a.svg', svg('<svg viewBox="0 0 64 64"><image href="x.png"/></svg>')), /drawing only/);
    assert.match(pictureProblem('a.svg', svg(`<svg viewBox="0 0 64 64">${' '.repeat(60 * 1024)}</svg>`)), /50 KB/);
    assert.match(pictureProblem('a.gif', Buffer.alloc(10)), /PNG, JPG or SVG/);
});

test('every guide opens with its game logo and closes with who owns the artwork', async () => {
    for (const [key, config] of Object.entries(await registry())) {
        if (key === 'custom') continue;
        const guide = read(`docs/servers/${GUIDE_NAMES[key] || key}.md`).replace(/\r\n/g, '\n').trim();
        const last = guide.slice(guide.lastIndexOf('\n!!! '));
        assert.match(last, /^\n!!! info "Game artwork and trademarks"\n {4}\S.*belong to \S.*does not own/s, `${key}: ownership notice at the bottom`);
        if (NO_PICTURE_YET.includes(key)) continue;
        const name = path.basename(config.meta.icon);
        assert.ok(guide.split('\n')[0].includes(`assets/images/games/${name}`), `${key}: logo on the first line`);
        assert.deepStrictEqual(fs.readFileSync(path.join(root, 'docs/assets/images/games', name)),
            fs.readFileSync(path.join(root, 'public', config.meta.icon)), `${key}: same picture as the app`);
    }
});

const registry = async () => (await import(pathToFileURL(path.join(root, 'public', 'configs', 'index.js')).href)).ServerTypeRegistry;

test('an unfinished game is reported with every missing part', () => {
    const config = { meta: { icon: '🎮' } };

    assert.deepStrictEqual(pictureGaps('made-up', config, () => null), ['press image in public/logos']);
    assert.deepStrictEqual(guideGaps('made-up', config, () => ''), ['guide docs/servers/made-up.md']);

    const bare = guideGaps('made-up', config, file => (file.endsWith('made-up.md') ? '| Install | Tested |\n| Start | Fine |' : ''));
    assert.ok(bare.includes('press image on the guide'));
    assert.ok(bare.includes('tested mark for "Start"'), 'a mark outside the four is not accepted');
    assert.ok(!bare.includes('tested mark for "Install"'));
});

test('a finished game has no gaps', () => {
    const config = { meta: { icon: 'logos/newLogo.png' } };
    const files = {
        'public/logos/newLogo.png': 'png',
        'docs/assets/images/games/newLogo.png': 'png',
        'docs/servers/new.md': `![New](../assets/images/games/newLogo.png)\n${CHECKS.map(check => `| ${check} | Untested |`).join('\n')}`,
        'docs/servers/index.md': '[New](new.md)',
        'mkdocs.yml': 'servers/new.md',
    };
    const readFile = file => files[file] || '';

    assert.deepStrictEqual(pictureGaps('new', config, () => png(256, 256)), []);
    assert.deepStrictEqual(guideGaps('new', config, readFile), []);
});

test('every game has its press image', async () => {
    for (const [key, config] of Object.entries(await registry())) {
        if (key === 'custom') continue;
        const gaps = pictureGaps(key, config);
        if (NO_PICTURE_YET.includes(key)) assert.notDeepStrictEqual(gaps, [], `${key} has a picture now: take it off NO_PICTURE_YET`);
        else assert.deepStrictEqual(gaps, [], key);
    }
});

test('every new game has a complete guide', async () => {
    for (const [key, config] of Object.entries(await registry())) {
        if (key === 'custom' || OLDER_GUIDES.includes(key)) continue;
        assert.deepStrictEqual(guideGaps(key, config), [], key);
    }
});
