import assert from 'node:assert/strict';
import test from 'node:test';

import {
    addRecentFolder,
    groupRecentFolders,
    normalizeFolderPath,
    parseRecentFolders,
    removeRecentFolder,
    setRecentBase,
} from '../ui/recent-folders.js';

test('normalizeFolderPath drops trailing separators but keeps a drive root', () => {
    assert.equal(
        normalizeFolderPath('E:\\Data\\Step 7\\IE Step 7 English v003\\'),
        'E:\\Data\\Step 7\\IE Step 7 English v003',
    );
    assert.equal(normalizeFolderPath('  E:\\Data\\Step 7  '), 'E:\\Data\\Step 7');
    assert.equal(normalizeFolderPath('/media/show//'), '/media/show');
    assert.equal(normalizeFolderPath('E:\\'), 'E:\\');
    assert.equal(normalizeFolderPath('E:'), 'E:');
});

test('parseRecentFolders reads the old plain-path list and merges duplicates', () => {
    const saved = JSON.stringify([
        'E:\\Data\\Step 7\\Day 1\\',
        { folder: 'E:\\Data\\Step 7\\Day 2', base: 'E:\\Data\\Step 7\\base.vmix' },
        'e:\\data\\step 7\\day 1',
    ]);

    assert.deepEqual(parseRecentFolders(saved), [
        { folder: 'E:\\Data\\Step 7\\Day 1' },
        { folder: 'E:\\Data\\Step 7\\Day 2', base: 'E:\\Data\\Step 7\\base.vmix' },
    ]);
    assert.deepEqual(parseRecentFolders(null), []);
    assert.deepEqual(parseRecentFolders('not json'), []);
});

test('addRecentFolder moves a folder to the front once, with or without a trailing slash', () => {
    const base = 'E:\\Data\\base.vmix';
    let recent = addRecentFolder([], 'E:\\Data\\Day 1', base, 50);
    recent = addRecentFolder(recent, 'E:\\Data\\Day 2', base, 50);
    recent = addRecentFolder(recent, 'E:\\Data\\Day 1\\', undefined, 50);

    assert.deepEqual(recent, [
        { folder: 'E:\\Data\\Day 1', base }, // base kept from before
        { folder: 'E:\\Data\\Day 2', base },
    ]);
    assert.equal(addRecentFolder(recent, 'E:\\Other', null, 2).length, 2);
});

test('setRecentBase and removeRecentFolder match folders with or without a trailing slash', () => {
    const recent = [{ folder: 'E:\\Data\\Day 1' }, { folder: 'E:\\Data\\Day 2' }];

    assert.deepEqual(setRecentBase(recent, 'E:\\Data\\Day 1\\', 'E:\\Data\\base.vmix')[0], {
        folder: 'E:\\Data\\Day 1',
        base: 'E:\\Data\\base.vmix',
    });
    assert.deepEqual(removeRecentFolder(recent, 'E:\\Data\\Day 2\\'), [
        { folder: 'E:\\Data\\Day 1' },
    ]);
});

test('groupRecentFolders groups by base and puts folders in natural order', () => {
    const eventBase = 'E:\\Event\\base.vmix';
    const otherBase = 'D:\\Other\\base.vmix';
    const recent = [
        { folder: 'E:\\Event\\Day 10', base: eventBase },
        { folder: 'D:\\Other\\Intro', base: otherBase },
        { folder: 'E:\\Event\\Day 2', base: eventBase },
        { folder: 'C:\\Loose', base: null },
        { folder: 'E:\\Event\\Day 1', base: eventBase.toUpperCase() },
        { folder: 'F:\\Unknown' },
    ];

    const groups = groupRecentFolders(recent);

    assert.deepEqual(
        groups.map((g) => [g.base, g.location, g.folders.map((f) => f.label)]),
        [
            [eventBase, 'E:\\Event', ['Day 1', 'Day 2', 'Day 10']],
            [otherBase, 'D:\\Other', ['Intro']],
            [null, null, ['C:\\Loose', 'F:\\Unknown']],
        ],
    );
});

test('groupRecentFolders shows the whole path for a folder outside its base location', () => {
    const [group] = groupRecentFolders([
        { folder: 'E:\\Event', base: 'E:\\Event\\base.vmix' },
        { folder: 'E:\\Eventual\\Day 1', base: 'E:\\Event\\base.vmix' },
    ]);

    assert.deepEqual(
        group?.folders.map((f) => f.label),
        ['Event', 'E:\\Eventual\\Day 1'],
    );
});

test('groupRecentFolders indents folders that are inside another folder of the group', () => {
    const base = 'E:\\Event\\base.vmix';
    const [group] = groupRecentFolders([
        { folder: 'E:\\Event\\Day 10', base },
        { folder: 'E:\\Event 2', base },
        { folder: 'E:\\Event\\Day 2\\Intro', base },
        { folder: 'E:\\Event', base },
        { folder: 'E:\\Event\\Day 2', base },
        { folder: 'E:\\Event\\Day 1', base },
    ]);

    assert.deepEqual(
        group?.folders.map((f) => [f.label, f.depth]),
        [
            ['Event', 0],
            ['Day 1', 1],
            ['Day 2', 1],
            ['Intro', 2],
            ['Day 10', 1],
            ['E:\\Event 2', 0],
        ],
    );
});

test('groupRecentFolders keeps unrelated folders in the order they were used', () => {
    const [group] = groupRecentFolders([
        { folder: 'C:' + String.fromCharCode(92) + 'Show 10', base: null },
        { folder: 'C:' + String.fromCharCode(92) + 'Show 2', base: null },
        { folder: 'C:' + String.fromCharCode(92) + 'Show 1', base: null },
    ]);

    assert.deepEqual(
        group?.folders.map((f) => f.label),
        [
            'C:' + String.fromCharCode(92) + 'Show 10',
            'C:' + String.fromCharCode(92) + 'Show 2',
            'C:' + String.fromCharCode(92) + 'Show 1',
        ],
    );
});

test('groupRecentFolders orders a folder by its most recent child', () => {
    const [group] = groupRecentFolders([
        { folder: 'D:' + String.fromCharCode(92) + 'B', base: null },
        {
            folder: 'D:' + String.fromCharCode(92) + 'A' + String.fromCharCode(92) + 'Day 2',
            base: null,
        },
        { folder: 'D:' + String.fromCharCode(92) + 'A', base: null },
        {
            folder: 'D:' + String.fromCharCode(92) + 'A' + String.fromCharCode(92) + 'Day 1',
            base: null,
        },
    ]);

    assert.deepEqual(
        group?.folders.map((f) => [f.label, f.depth]),
        [
            ['D:' + String.fromCharCode(92) + 'B', 0],
            ['D:' + String.fromCharCode(92) + 'A', 0],
            ['Day 1', 1],
            ['Day 2', 1],
        ],
    );
});
