import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
    defaultItemOptions,
    hasConfigFile,
    type FolderConfig,
    parseConfig,
    parseLegacyConfig,
    readConfig,
    writeConfig,
} from '../backend/config-file.js';

const VFP = 'folder-player.vfp';
const TXT = 'folder-player.txt';

function withFolder<T>(run: (folderPath: string) => T) {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-config-file-'));
    try {
        return run(folderPath);
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
}

const readJson = (folderPath: string) =>
    JSON.parse(fs.readFileSync(path.join(folderPath, VFP), 'utf-8'));

// Saves `config` over a file that holds `existing` and returns what is on disk afterwards
function saveOver(existing: unknown, config: FolderConfig) {
    return withFolder((folderPath) => {
        fs.writeFileSync(path.join(folderPath, VFP), JSON.stringify(existing));
        writeConfig(folderPath, config);
        return readJson(folderPath);
    });
}

test('parseConfig reads item options with defaults filled in', () => {
    const { config, alerts } = parseConfig(
        JSON.stringify({
            version: 1,
            items: [
                {
                    key: '03',
                    types: ['Image', 'AudioFile'],
                    cam: true,
                    mic: true,
                    loop: true,
                    volume: 150,
                },
                { key: '5', types: ['Photos'], seconds: 5 },
            ],
        }),
    );

    assert.deepEqual(config.get('3'), {
        ...defaultItemOptions(),
        types: ['AudioFile', 'Image'],
        cam: true,
        mic: true,
        loop: true,
        volume: 150,
    });
    assert.equal(config.get('5')!.seconds, 5);
    assert.equal(config.get('5')!.volume, 100);
    assert.deepEqual(alerts, []);
});

test('writeConfig and readConfig round-trip every option', () => {
    withFolder((folderPath) => {
        assert.equal(readConfig(folderPath), null);

        const config = new Map([
            [
                '1',
                {
                    types: ['Video', 'Image'],
                    cam: true,
                    mic: true,
                    loop: true,
                    volume: 80,
                    seconds: 3,
                },
            ],
            ['7', { ...defaultItemOptions(), mic: true }],
        ]);
        writeConfig(folderPath, config);

        const result = readConfig(folderPath)!;
        assert.deepEqual(result.config, config);
        assert.deepEqual(result.alerts, []);
    });
});

test('writeConfig pretty-prints the file with a trailing newline', () => {
    withFolder((folderPath) => {
        writeConfig(folderPath, new Map([['3', { ...defaultItemOptions(), cam: true }]]));

        assert.equal(
            fs.readFileSync(path.join(folderPath, VFP), 'utf-8'),
            '{\n    "version": 1,\n    "items": [\n        {\n            "key": "3",\n            "cam": true\n        }\n    ]\n}\n',
        );
    });
});

test('writeConfig leaves default values out and keeps types in a fixed order', () => {
    withFolder((folderPath) => {
        writeConfig(
            folderPath,
            new Map([
                [
                    '1',
                    {
                        ...defaultItemOptions(),
                        types: ['Image', 'Video'],
                        loop: true,
                        volume: 100,
                        seconds: 10,
                    },
                ],
            ]),
        );

        assert.deepEqual(readJson(folderPath).items, [
            { key: '1', types: ['Video', 'Image'], loop: true },
        ]);
    });
});

test('writeConfig leaves out keys that only have types', () => {
    withFolder((folderPath) => {
        writeConfig(
            folderPath,
            new Map([
                ['1', { ...defaultItemOptions(), types: ['Video'] }],
                ['2', { ...defaultItemOptions(), types: ['Image'], cam: true }],
            ]),
        );

        assert.deepEqual(
            readJson(folderPath).items.map((item: { key: string }) => item.key),
            ['2'],
        );
    });
});

test('writeConfig sorts keys in playlist order: 3_1 after 3 and before 10', () => {
    withFolder((folderPath) => {
        const config = new Map(
            ['10', '3_2', '3', '3_1', '2'].map((key) => [
                key,
                { ...defaultItemOptions(), loop: true },
            ]),
        );
        writeConfig(folderPath, config);

        assert.deepEqual(
            readJson(folderPath).items.map((item: { key: string }) => item.key),
            ['2', '3', '3_1', '3_2', '10'],
        );
    });
});

test('writeConfig keeps unknown top-level and item fields', () => {
    const saved = saveOver(
        {
            version: 1,
            preset: 'Old.vmix',
            theme: { accent: 'red' },
            items: [
                { key: '1', cam: true, future: [1, 2] },
                { key: '2', loop: true },
            ],
        },
        new Map([
            ['1', { ...defaultItemOptions(), mic: true }],
            ['2', { ...defaultItemOptions(), loop: true, volume: 50 }],
        ]),
    );

    assert.deepEqual(saved, {
        version: 1,
        preset: 'Old.vmix',
        items: [
            { key: '1', mic: true, future: [1, 2] },
            { key: '2', loop: true, volume: 50 },
        ],
        theme: { accent: 'red' },
    });
});

test('writeConfig keeps an item with unknown fields when its options are all defaults', () => {
    const saved = saveOver(
        { version: 1, items: [{ key: '1', cam: true, future: 'x' }] },
        new Map([['1', defaultItemOptions()]]),
    );

    assert.deepEqual(saved.items, [{ key: '1', future: 'x' }]);
});

test('writeConfig does not lower a newer file version', () => {
    const saved = saveOver({ version: 2, items: [] }, new Map());

    assert.equal(saved.version, 2);
});

test('writeConfig replaces a file that is not valid JSON', () => {
    withFolder((folderPath) => {
        fs.writeFileSync(path.join(folderPath, VFP), '{ not json');
        writeConfig(folderPath, new Map([['1', { ...defaultItemOptions(), cam: true }]]));

        assert.deepEqual(readJson(folderPath), { version: 1, items: [{ key: '1', cam: true }] });
    });
});

test('writeConfig leaves no temporary file behind', () => {
    withFolder((folderPath) => {
        writeConfig(folderPath, new Map());

        assert.deepEqual(fs.readdirSync(folderPath), [VFP]);
    });
});

test('writeConfig rejects out-of-range values without touching the file', () => {
    withFolder((folderPath) => {
        const config = new Map([['1', { ...defaultItemOptions(), volume: 1001 }]]);
        assert.throws(
            () => writeConfig(folderPath, config),
            /Volume for 1 must be .* between 0 and 1000/,
        );

        config.set('1', { ...defaultItemOptions(), seconds: NaN });
        assert.throws(() => writeConfig(folderPath, config), /Seconds per slide for 1 must be/);

        assert.deepEqual(fs.readdirSync(folderPath), []);
    });
});

test('readConfig reports invalid JSON as an error on the whole folder', () => {
    withFolder((folderPath) => {
        fs.writeFileSync(path.join(folderPath, VFP), '{ not json');

        const result = readConfig(folderPath)!;

        assert.equal(result.config.size, 0);
        assert.equal(result.alerts.length, 1);
        assert.equal(result.alerts[0].key, '');
        assert.equal(result.alerts[0].type, 'error');
        assert.match(result.alerts[0].msg, /^The config file can't be read: /);
    });
});

test('parseConfig warns about out-of-range and wrong-typed values and uses the defaults', () => {
    const { config, alerts } = parseConfig(
        JSON.stringify({
            items: [
                { key: '3', volume: 2000, seconds: 0 },
                { key: '4', cam: 'yes', types: ['Sound'] },
            ],
        }),
    );

    assert.deepEqual(config.get('3'), defaultItemOptions());
    assert.deepEqual(config.get('4'), defaultItemOptions());
    assert.deepEqual(
        alerts.map((alert) => [alert.key, alert.type]),
        [
            ['3', 'warning'],
            ['3', 'warning'],
            ['4', 'warning'],
            ['4', 'warning'],
        ],
    );
    assert.match(alerts[0].msg, /Volume 2000 is out of range \(0–1000%\), using 100%/);
    assert.match(alerts[1].msg, /Seconds 0 is out of range \(1–1000s\), using 10s/);
});

test('parseConfig warns about a file from a newer version and still reads what it knows', () => {
    const { config, alerts } = parseConfig(
        JSON.stringify({ version: 2, items: [{ key: '1', cam: true, newer: 1 }] }),
    );

    assert.equal(config.get('1')!.cam, true);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].key, '');
    assert.equal(alerts[0].type, 'warning');
    assert.match(alerts[0].msg, /newer version/);
});

test('parseConfig ignores an item without a valid key', () => {
    const { config, alerts } = parseConfig(
        JSON.stringify({ items: [{ cam: true }, { key: 'x' }] }),
    );

    assert.equal(config.size, 0);
    assert.equal(alerts.length, 2);
    assert.ok(alerts.every((alert) => alert.key === '' && alert.type === 'warning'));
});

test('parseLegacyConfig reads the text format and drops words it does not know', () => {
    const { config, alerts } = parseLegacyConfig(
        '03 AudioFile Image cam mic loop 150% future-option\r\n5 Photos 5s',
    );

    assert.deepEqual(config.get('3'), {
        ...defaultItemOptions(),
        types: ['AudioFile', 'Image'],
        cam: true,
        mic: true,
        loop: true,
        volume: 150,
    });
    assert.equal(config.get('5')!.seconds, 5);
    assert.deepEqual(config.get('5')!.types, ['Photos']);
    assert.deepEqual(alerts, []);
});

test('parseLegacyConfig splits a shared + line into one item per key', () => {
    const { config } = parseLegacyConfig('03+08 cam');

    assert.deepEqual([...config.keys()], ['3', '8']);
    assert.equal(config.get('8')!.cam, true);
});

test('parseLegacyConfig warns about out-of-range values and uses the defaults', () => {
    const { config, alerts } = parseLegacyConfig('3 2000% 0s');

    assert.equal(config.get('3')!.volume, 100);
    assert.equal(config.get('3')!.seconds, 10);
    assert.equal(alerts.length, 2);
    assert.equal(alerts[0].key, '3');
    assert.equal(alerts[0].type, 'warning');
    assert.match(alerts[0].msg, /Volume 2000% is out of range \(0–1000%\), using 100%/);
    assert.match(alerts[1].msg, /Seconds 0s is out of range \(1–1000s\), using 10s/);
});

test('readConfig reads a legacy folder-player.txt when there is no .vfp file', () => {
    withFolder((folderPath) => {
        fs.writeFileSync(path.join(folderPath, TXT), '1 Video cam 80%\r\n7 mic');

        const { config } = readConfig(folderPath)!;

        assert.deepEqual(config.get('1'), {
            ...defaultItemOptions(),
            types: ['Video'],
            cam: true,
            volume: 80,
        });
        assert.equal(config.get('7')!.mic, true);
        // Reading never changes files
        assert.deepEqual(fs.readdirSync(folderPath), [TXT]);
    });
});

test('readConfig prefers the .vfp file over a legacy .txt', () => {
    withFolder((folderPath) => {
        fs.writeFileSync(path.join(folderPath, TXT), '1 cam\r\n2 mic');
        fs.writeFileSync(
            path.join(folderPath, VFP),
            JSON.stringify({ version: 1, items: [{ key: '9', loop: true }] }),
        );

        assert.deepEqual([...readConfig(folderPath)!.config.keys()], ['9']);
    });
});

test('writeConfig deletes the legacy .txt after saving the .vfp', () => {
    withFolder((folderPath) => {
        fs.writeFileSync(path.join(folderPath, TXT), '1 cam');
        const { config } = readConfig(folderPath)!;

        writeConfig(folderPath, config);

        assert.deepEqual(fs.readdirSync(folderPath), [VFP]);
        assert.deepEqual(readJson(folderPath).items, [{ key: '1', cam: true }]);
    });
});

test('writeConfig keeps the legacy .txt when the save fails', () => {
    withFolder((folderPath) => {
        fs.writeFileSync(path.join(folderPath, TXT), '1 cam');

        assert.throws(() =>
            writeConfig(folderPath, new Map([['1', { ...defaultItemOptions(), volume: -1 }]])),
        );

        assert.deepEqual(fs.readdirSync(folderPath), [TXT]);
    });
});

test('hasConfigFile is true for either file name', () => {
    withFolder((folderPath) => {
        assert.equal(hasConfigFile(folderPath), false);

        fs.writeFileSync(path.join(folderPath, TXT), '');
        assert.equal(hasConfigFile(folderPath), true);

        fs.rmSync(path.join(folderPath, TXT));
        fs.writeFileSync(path.join(folderPath, VFP), '{}');
        assert.equal(hasConfigFile(folderPath), true);
    });
});

test('writeConfig falls back to writing in place when the rename keeps failing with EPERM', (t) => {
    withFolder((folderPath) => {
        fs.writeFileSync(path.join(folderPath, VFP), JSON.stringify({ version: 1, items: [] }));
        t.mock.method(fs, 'renameSync', () => {
            throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' });
        });
        const config: FolderConfig = new Map([['03', { ...defaultItemOptions(), cam: true }]]);
        writeConfig(folderPath, config);
        assert.equal(readJson(folderPath).items.length, 1);
        assert.equal(fs.existsSync(path.join(folderPath, `${VFP}.tmp`)), false);
    });
});
