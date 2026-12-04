import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createPresetFileRecursively, getRewrittenFilePath } from '../backend/preset-generator.js';
import { writeConfigFile } from './write-config.js';

const noTrash = { trash: async () => {} };

test('getRewrittenFilePath maps files under the rewrite source parent', () => {
    const baseParent = path.join(os.tmpdir(), 'folder-player-base-parent');
    const customParent = path.join(os.tmpdir(), 'folder-player-custom-parent');
    const mediaFile = path.join(baseParent, 'content', 'video.mp4');

    assert.equal(
        getRewrittenFilePath(mediaFile, baseParent, customParent),
        path.join(customParent, 'content', 'video.mp4'),
    );
});

test('getRewrittenFilePath handles custom parent paths with or without trailing slash', () => {
    const baseParent = path.join(os.tmpdir(), 'folder-player-base-parent');
    const customParent = path.join(os.tmpdir(), 'folder-player-custom-parent');
    const mediaFile = path.join(baseParent, 'content', 'video.mp4');
    const expectedPath = path.join(customParent, 'content', 'video.mp4');

    assert.equal(getRewrittenFilePath(mediaFile, baseParent, customParent), expectedPath);
    assert.equal(
        getRewrittenFilePath(mediaFile, baseParent, customParent + path.sep),
        expectedPath,
    );
});

test('getRewrittenFilePath maps UNC network paths with a local custom parent', () => {
    const sourceParent = String.raw`\\192.168.99.125\Share\Live Stream\July 24-28 \EU English v001`;
    const mediaFile = path.join(sourceParent, 'Day 1', '01 Video.mp4');
    const customParent = String.raw`D:\Livestream`;

    assert.equal(
        getRewrittenFilePath(mediaFile, sourceParent, customParent),
        path.join(customParent, 'Day 1', '01 Video.mp4'),
    );
});

test('getRewrittenFilePath maps UNC network paths with a UNC custom parent', () => {
    const sourceParent = String.raw`\\192.168.99.123\Share\Live Stream\July 24-28`;
    const mediaFile = path.join(sourceParent, 'EU English v001', 'Day 1', '01 Video.mp4');
    const customParent = String.raw`\\192.168.99.126\Live_Output`;

    assert.equal(
        getRewrittenFilePath(mediaFile, sourceParent, customParent),
        path.join(customParent, 'EU English v001', 'Day 1', '01 Video.mp4'),
    );
});

test('getRewrittenFilePath does not rewrite files outside the UNC source parent', () => {
    const sourceParent = String.raw`\\192.168.99.123\Share\Live Stream\July 24-28\EU English v001`;
    const mediaFile = String.raw`\\192.168.99.126\Other_Share\Day 1\01 Video.mp4`;
    const customParent = String.raw`D:\Livestream`;

    assert.equal(getRewrittenFilePath(mediaFile, sourceParent, customParent), mediaFile);
});

test('createPresetFileRecursively preserves nearby base preset parent folder in custom parent paths', async () => {
    const parentPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-parent-'));
    const contentPath = path.join(parentPath, 'content');
    const customParentPath = path.join(os.tmpdir(), 'folder-player-custom-parent');

    try {
        fs.mkdirSync(contentPath);
        fs.writeFileSync(
            path.join(parentPath, 'base file.vmix'),
            '<Preset>\r\n  <State />\r\n</Preset>',
        );
        writeConfigFile(contentPath);
        fs.writeFileSync(path.join(contentPath, '01 Video.mp4'), '');

        await createPresetFileRecursively(contentPath, '', false, customParentPath, noTrash);

        const outputPath = path.join(contentPath, 'content.vmix');
        const output = fs.readFileSync(outputPath, 'utf-8');
        const rewrittenMediaPath = path.join(
            customParentPath,
            path.basename(parentPath),
            'content',
            '01 Video.mp4',
        );

        assert.match(output, new RegExp(escapeRegExp(rewrittenMediaPath)));
        assert.doesNotMatch(
            output,
            new RegExp(escapeRegExp(path.join(contentPath, '01 Video.mp4'))),
        );
    } finally {
        fs.rmSync(parentPath, { recursive: true, force: true });
    }
});

test('createPresetFileRecursively reports missing bases per folder and continues recursively', async () => {
    const rootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-recursive-'));
    const successPath = path.join(rootPath, 'success');
    const failurePath = path.join(rootPath, 'branch', 'failure');

    try {
        fs.mkdirSync(successPath);
        fs.mkdirSync(failurePath, { recursive: true });

        fs.writeFileSync(path.join(successPath, 'base.vmix'), '<Preset>\r\n<State />\r\n</Preset>');
        writeConfigFile(successPath);
        fs.writeFileSync(path.join(successPath, '01 Video.mp4'), '');
        writeConfigFile(failurePath);
        fs.writeFileSync(path.join(failurePath, '01 Video.mp4'), '');

        const report = await createPresetFileRecursively(rootPath, '', false, '', noTrash);
        const successReport = report.find(({ folder }) => folder === successPath);
        const failureReport = report.find(({ folder }) => folder === failurePath);

        assert.equal(report.length, 2);
        assert.equal(successReport?.alerts.length, 0);
        assert.equal(successReport?.baseFile, path.join(successPath, 'base.vmix'));
        assert.equal(failureReport?.baseFile, null);
        assert.equal(fs.existsSync(path.join(successPath, 'success.vmix')), true);
        assert.match(failureReport?.alerts[0]?.msg ?? '', /Not able to find the base preset/);
        assert.equal(fs.existsSync(path.join(failurePath, 'failure.vmix')), false);
    } finally {
        fs.rmSync(rootPath, { recursive: true, force: true });
    }
});

test('createPresetFileRecursively builds the selected folder without a config file, but not subfolders', async () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-no-config-'));
    const photosPath = path.join(folderPath, '02 Photos');

    try {
        fs.mkdirSync(photosPath);
        fs.writeFileSync(path.join(folderPath, 'base.vmix'), '<Preset>\r\n<State />\r\n</Preset>');
        fs.writeFileSync(path.join(folderPath, '01 Video.mp4'), '');
        fs.writeFileSync(path.join(photosPath, 'a.jpg'), '');

        const report = await createPresetFileRecursively(folderPath, '', false, '', noTrash);

        assert.deepEqual(
            report.map(({ folder }) => folder),
            [folderPath],
        );
        assert.equal(
            fs.existsSync(path.join(folderPath, `${path.basename(folderPath)}.vmix`)),
            true,
        );
        assert.equal(fs.existsSync(path.join(photosPath, '02 Photos.vmix')), false);
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('createPresetFileRecursively rejects filesystem roots', async () => {
    const filesystemRoot = path.parse(process.cwd()).root;

    await assert.rejects(
        () => createPresetFileRecursively(filesystemRoot, '', false, '', noTrash),
        /Please select a content folder instead of a filesystem root/,
    );
});

test('createPresetFileRecursively puts Mic before Cam when both are selected', async () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-camera-mic-'));
    const basePath = path.join(folderPath, 'base.vmix');

    try {
        fs.writeFileSync(
            basePath,
            '<Preset>\r\n' +
                '<Input Title="Cam" Key="cam-key" />\r\n' +
                '<Input Title="Mic" Key="mic-key" />\r\n' +
                '<State />\r\n</Preset>',
        );
        writeConfigFile(folderPath, [{ key: '1', cam: true, mic: true }]);
        fs.writeFileSync(path.join(folderPath, '01 Image.jpg'), '');

        const report = await createPresetFileRecursively(folderPath, '', false, '', noTrash);
        const output = fs.readFileSync(
            path.join(folderPath, `${path.basename(folderPath)}.vmix`),
            'utf-8',
        );

        assert.equal(report[0].alerts.length, 0);
        assert.match(output, /Overlay0="mic-key" Overlay1="cam-key"/);
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('createPresetFileRecursively uses only Cam for a camera-only image', async () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-image-camera-'));
    const basePath = path.join(folderPath, 'base.vmix');

    try {
        fs.writeFileSync(
            basePath,
            '<Preset>\r\n<Input Title="Cam" Key="cam-key" />\r\n<Input Title="Mic" Key="mic-key" />\r\n<State />\r\n</Preset>',
        );
        writeConfigFile(folderPath, [{ key: '1', cam: true }]);
        fs.writeFileSync(path.join(folderPath, '01 Image.jpg'), '');

        await createPresetFileRecursively(folderPath, '', false, '', noTrash);
        const output = fs.readFileSync(
            path.join(folderPath, `${path.basename(folderPath)}.vmix`),
            'utf-8',
        );

        assert.match(output, /Overlay0="cam-key" Overlay1="[^"]+"/);
        assert.doesNotMatch(output, /Overlay0="mic-key"/);
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('createPresetFileRecursively emits multiple visuals individually', async () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-multiple-visuals-'));
    const basePath = path.join(folderPath, 'base.vmix');

    try {
        fs.writeFileSync(basePath, '<Preset>\r\n<State />\r\n</Preset>');
        writeConfigFile(folderPath);
        fs.writeFileSync(path.join(folderPath, '01 Image.png'), '');
        fs.mkdirSync(path.join(folderPath, '01 Photos'));

        await createPresetFileRecursively(folderPath, '', false, '', noTrash);
        const output = fs.readFileSync(
            path.join(folderPath, `${path.basename(folderPath)}.vmix`),
            'utf-8',
        );

        assert.equal((output.match(/<Input/g) ?? []).length, 2);
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('createPresetFileRecursively reports each missing camera base input once', async () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-camera-errors-'));
    const basePath = path.join(folderPath, 'base.vmix');

    try {
        fs.writeFileSync(basePath, '<Preset>\r\n<State />\r\n</Preset>');
        writeConfigFile(folderPath, [
            { key: '1', mic: true },
            { key: '2', cam: true },
            { key: '3', mic: true, cam: true },
        ]);
        fs.writeFileSync(path.join(folderPath, '01 Image.jpg'), '');
        fs.writeFileSync(path.join(folderPath, '02 Image.jpg'), '');
        fs.writeFileSync(path.join(folderPath, '03 Image.jpg'), '');

        const report = await createPresetFileRecursively(folderPath, '', false, '', noTrash);
        const alerts = report[0].alerts;

        assert.equal(alerts.length, 2);
        assert.deepEqual(
            alerts.map((alert) => [alert.key, alert.type]),
            [
                ['', 'error'],
                ['', 'error'],
            ],
        );
        assert.equal(alerts.filter((alert) => alert.msg.includes("'Mic' input")).length, 1);
        assert.equal(alerts.filter((alert) => alert.msg.includes("'Cam' input")).length, 1);
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('createPresetFileRecursively puts camera directly on PowerPoint inputs', async () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-pptx-camera-'));
    const basePath = path.join(folderPath, 'base.vmix');

    try {
        fs.writeFileSync(
            basePath,
            '<Preset>\r\n<Input Title="Cam" Key="cam-key" />\r\n<State />\r\n</Preset>',
        );
        writeConfigFile(folderPath, [{ key: '1', cam: true }]);
        fs.writeFileSync(path.join(folderPath, '01 Deck.pptx'), '');

        await createPresetFileRecursively(folderPath, '', false, '', noTrash);
        const output = fs.readFileSync(
            path.join(folderPath, `${path.basename(folderPath)}.vmix`),
            'utf-8',
        );

        assert.match(output, /Type="3"[^>]*Overlay0="cam-key"/s);
        assert.doesNotMatch(output, /Type="12"/);
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('createPresetFileRecursively reads seconds and volume from item options', async () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-item-options-'));

    try {
        fs.writeFileSync(path.join(folderPath, 'base.vmix'), '<Preset>\r\n<State />\r\n</Preset>');
        writeConfigFile(folderPath, [
            { key: '1', types: ['Photos'], seconds: 5 },
            { key: '2', types: ['AudioFile'], volume: 50 },
        ]);
        fs.mkdirSync(path.join(folderPath, '01 Photos'));
        fs.writeFileSync(path.join(folderPath, '02 Audio.mp3'), '');

        await createPresetFileRecursively(folderPath, '', false, '', noTrash);
        const output = fs.readFileSync(
            path.join(folderPath, `${path.basename(folderPath)}.vmix`),
            'utf-8',
        );

        assert.match(output, /Type="2"[^>]*PictureTransition="5"/s);
        assert.match(output, /Type="13"[^>]*VolumeF="0.50"/s);
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

function escapeRegExp(text: string) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// A content folder with a base preset and one video, named `folderName`, in a temp parent
async function withContentFolder<T>(
    folderName: string,
    run: (folderPath: string, parentPath: string) => Promise<T>,
) {
    const parentPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-preset-name-'));
    const folderPath = path.join(parentPath, folderName);
    try {
        fs.mkdirSync(folderPath);
        fs.writeFileSync(path.join(folderPath, 'base.vmix'), '<Preset>\r\n<State />\r\n</Preset>');
        fs.writeFileSync(path.join(folderPath, '01 Video.mp4'), '');
        return await run(folderPath, parentPath);
    } finally {
        fs.rmSync(parentPath, { recursive: true, force: true });
    }
}

function recordingTrash(fail = false) {
    const trashed: string[] = [];
    return {
        trashed,
        trash: async (filePath: string) => {
            trashed.push(filePath);
            if (fail) throw new Error('Recycle Bin is unavailable');
        },
    };
}

const readConfigJson = (folderPath: string) =>
    JSON.parse(fs.readFileSync(path.join(folderPath, 'folder-player.vfp'), 'utf-8'));

test('createPresetFileRecursively records the preset name in a folder without a config file', async () => {
    await withContentFolder('Film Night', async (folderPath) => {
        await createPresetFileRecursively(folderPath, '', false, '', noTrash);

        assert.deepEqual(readConfigJson(folderPath), {
            version: 1,
            preset: 'Film Night.vmix',
            items: [],
        });
    });
});

test('createPresetFileRecursively records the preset name next to the existing item options', async () => {
    await withContentFolder('Film Night', async (folderPath) => {
        writeConfigFile(folderPath, [{ key: '1', loop: true }], { theme: 'kept' });

        await createPresetFileRecursively(folderPath, '', false, '', noTrash);

        assert.deepEqual(readConfigJson(folderPath), {
            version: 1,
            preset: 'Film Night.vmix',
            items: [{ key: '1', loop: true }],
            theme: 'kept',
        });
    });
});

test('createPresetFileRecursively moves a legacy folder-player.txt into the new config file', async () => {
    await withContentFolder('Film Night', async (folderPath) => {
        fs.writeFileSync(path.join(folderPath, 'folder-player.txt'), '1 Video loop 50%');

        await createPresetFileRecursively(folderPath, '', false, '', noTrash);

        assert.deepEqual(readConfigJson(folderPath), {
            version: 1,
            preset: 'Film Night.vmix',
            items: [{ key: '1', types: ['Video'], loop: true, volume: 50 }],
        });
        assert.equal(fs.existsSync(path.join(folderPath, 'folder-player.txt')), false);
    });
});

test('createPresetFileRecursively moves the old preset to the Recycle Bin after a folder rename', async () => {
    await withContentFolder('Film Night', async (folderPath) => {
        const oldPath = path.join(folderPath, 'Movie Night.vmix');
        fs.writeFileSync(oldPath, '<Preset />');
        writeConfigFile(folderPath, [], { preset: 'Movie Night.vmix' });
        const { trash, trashed } = recordingTrash();

        const report = await createPresetFileRecursively(folderPath, '', false, '', { trash });

        assert.deepEqual(trashed, [oldPath]);
        assert.deepEqual(
            report[0].alerts.map((alert) => [alert.key, alert.type, alert.msg]),
            [
                [
                    '',
                    'warning',
                    "Moved the old preset 'Movie Night.vmix' to the Recycle Bin (the folder was renamed).",
                ],
            ],
        );
        assert.equal(readConfigJson(folderPath).preset, 'Film Night.vmix');
        assert.equal(fs.existsSync(path.join(folderPath, 'Film Night.vmix')), true);
    });
});

test('createPresetFileRecursively trashes nothing for a rename that only changes the case', async () => {
    await withContentFolder('Film Night', async (folderPath) => {
        writeConfigFile(folderPath, [], { preset: 'film night.vmix' });
        const { trash, trashed } = recordingTrash();

        const report = await createPresetFileRecursively(folderPath, '', false, '', { trash });

        assert.deepEqual(trashed, []);
        assert.deepEqual(report[0].alerts, []);
        assert.equal(readConfigJson(folderPath).preset, 'Film Night.vmix');
    });
});

test('createPresetFileRecursively trashes nothing for a stored preset that is not a plain file name', async () => {
    await withContentFolder('Film Night', async (folderPath, parentPath) => {
        fs.writeFileSync(path.join(parentPath, 'Outside.vmix'), '<Preset />');
        fs.mkdirSync(path.join(folderPath, 'sub'));
        fs.writeFileSync(path.join(folderPath, 'sub', 'Inner.vmix'), '<Preset />');

        for (const stored of [
            '../Outside.vmix',
            '..\\Outside.vmix',
            'sub/Inner.vmix',
            'sub\\Inner.vmix',
            path.join(parentPath, 'Outside.vmix'),
            '..',
        ]) {
            writeConfigFile(folderPath, [], { preset: stored });
            const { trash, trashed } = recordingTrash();

            await createPresetFileRecursively(folderPath, '', false, '', { trash });

            assert.deepEqual(trashed, [], stored);
        }
    });
});

test('createPresetFileRecursively trashes only .vmix files that are not base presets', async () => {
    await withContentFolder('Film Night', async (folderPath) => {
        fs.writeFileSync(path.join(folderPath, 'notes.txt'), '');
        const { trash, trashed } = recordingTrash();

        for (const stored of ['notes.txt', 'base.vmix']) {
            writeConfigFile(folderPath, [], { preset: stored });
            await createPresetFileRecursively(folderPath, '', false, '', { trash });
        }

        assert.deepEqual(trashed, []);
    });
});

test('createPresetFileRecursively trashes nothing when the stored preset file is missing', async () => {
    await withContentFolder('Film Night', async (folderPath) => {
        writeConfigFile(folderPath, [], { preset: 'Gone.vmix' });
        const { trash, trashed } = recordingTrash();

        const report = await createPresetFileRecursively(folderPath, '', false, '', { trash });

        assert.deepEqual(trashed, []);
        assert.deepEqual(report[0].alerts, []);
        assert.equal(readConfigJson(folderPath).preset, 'Film Night.vmix');
    });
});

test('createPresetFileRecursively warns and carries on when the Recycle Bin move fails', async () => {
    await withContentFolder('Film Night', async (folderPath) => {
        fs.writeFileSync(path.join(folderPath, 'Movie Night.vmix'), '<Preset />');
        writeConfigFile(folderPath, [], { preset: 'Movie Night.vmix' });
        const { trash, trashed } = recordingTrash(true);

        const report = await createPresetFileRecursively(folderPath, '', false, '', { trash });

        assert.equal(trashed.length, 1);
        assert.equal(report[0].alerts.length, 1);
        assert.equal(report[0].alerts[0].type, 'warning');
        assert.match(report[0].alerts[0].msg, /Could not move the old preset 'Movie Night.vmix'/);
        assert.match(report[0].alerts[0].msg, /Recycle Bin is unavailable/);
        assert.equal(fs.existsSync(path.join(folderPath, 'Film Night.vmix')), true);
        assert.equal(readConfigJson(folderPath).preset, 'Film Night.vmix');
    });
});

test('createPresetFileRecursively keeps an unreadable config file as it is', async () => {
    await withContentFolder('Film Night', async (folderPath) => {
        fs.writeFileSync(path.join(folderPath, 'folder-player.vfp'), '{ not json');

        await createPresetFileRecursively(folderPath, '', false, '', noTrash);

        assert.equal(
            fs.readFileSync(path.join(folderPath, 'folder-player.vfp'), 'utf-8'),
            '{ not json',
        );
    });
});

test('createPresetFileRecursively stops at a playlist and ignores a config file inside it', async () => {
    const rootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-stop-'));
    const dayPath = path.join(rootPath, 'Day 1');
    const innerPath = path.join(dayPath, 'Inner');

    try {
        fs.mkdirSync(innerPath, { recursive: true });
        fs.writeFileSync(path.join(rootPath, 'base.vmix'), '<Preset>\r\n<State />\r\n</Preset>');
        writeConfigFile(dayPath);
        writeConfigFile(innerPath);
        fs.writeFileSync(path.join(dayPath, '01 Video.mp4'), '');
        fs.writeFileSync(path.join(innerPath, '01 Video.mp4'), '');

        const report = await createPresetFileRecursively(rootPath, '', false, '', noTrash);

        assert.deepEqual(
            report.map(({ folder }) => folder),
            [dayPath],
        );
        assert.equal(fs.existsSync(path.join(dayPath, 'Day 1.vmix')), true);
        assert.equal(fs.existsSync(path.join(innerPath, 'Inner.vmix')), false);
        assert.deepEqual(
            report[0].alerts.filter((alert) => alert.msg.includes('not playlists'))[0]?.files,
            ['Inner'],
        );
    } finally {
        fs.rmSync(rootPath, { recursive: true, force: true });
    }
});

test('createPresetFileRecursively builds the playlists below a folder and leaves its own numbered media alone', async () => {
    const rootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-stray-'));
    const dayPath = path.join(rootPath, 'Day 1');

    try {
        fs.mkdirSync(dayPath);
        fs.writeFileSync(path.join(rootPath, 'base.vmix'), '<Preset>\r\n<State />\r\n</Preset>');
        fs.writeFileSync(path.join(rootPath, '30 years intro.mp4'), '');
        writeConfigFile(dayPath);
        fs.writeFileSync(path.join(dayPath, '01 Video.mp4'), '');

        const report = await createPresetFileRecursively(rootPath, '', false, '', noTrash);

        assert.deepEqual(
            report.map(({ folder, playlist }) => [folder, playlist]),
            [
                [rootPath, false],
                [dayPath, true],
            ],
        );
        assert.match(report[0].alerts[0].msg, /1 item in this folder was ignored/);
        assert.equal(fs.existsSync(path.join(rootPath, 'folder-player.vfp')), false);
        assert.equal(fs.existsSync(path.join(dayPath, 'Day 1.vmix')), true);
    } finally {
        fs.rmSync(rootPath, { recursive: true, force: true });
    }
});

test('createPresetFileRecursively does not make a playlist of a folder below the selected one that has no config file', async () => {
    const rootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-empty-below-'));

    try {
        fs.mkdirSync(path.join(rootPath, 'Plain'));
        fs.writeFileSync(path.join(rootPath, 'Plain', '01 Video.mp4'), '');
        fs.writeFileSync(path.join(rootPath, 'base.vmix'), '<Preset>\r\n<State />\r\n</Preset>');

        const report = await createPresetFileRecursively(rootPath, '', false, '', noTrash);

        assert.deepEqual(report, []);
        assert.equal(fs.existsSync(path.join(rootPath, 'Plain', 'folder-player.vfp')), false);
    } finally {
        fs.rmSync(rootPath, { recursive: true, force: true });
    }
});

test('createPresetFileRecursively skips hidden folders', async () => {
    const rootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-hidden-'));
    const hiddenPath = path.join(rootPath, '.cache');

    try {
        fs.mkdirSync(hiddenPath);
        fs.writeFileSync(path.join(rootPath, 'base.vmix'), '<Preset>\r\n<State />\r\n</Preset>');
        writeConfigFile(hiddenPath);
        fs.writeFileSync(path.join(hiddenPath, '01 Video.mp4'), '');

        assert.deepEqual(await createPresetFileRecursively(rootPath, '', false, '', noTrash), []);
    } finally {
        fs.rmSync(rootPath, { recursive: true, force: true });
    }
});
