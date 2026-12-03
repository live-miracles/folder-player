import fs from 'node:fs';
import path from 'node:path';

// Writes a folder-player.vfp with the given items, for tests that need a config file
export function writeConfigFile(folderPath, items = [], extra = {}) {
    fs.writeFileSync(
        path.join(folderPath, 'folder-player.vfp'),
        JSON.stringify({ version: 1, ...extra, items }, null, 4) + '\n',
        'utf-8',
    );
}
