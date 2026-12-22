/** The App Installer tells people which permissions a package gets. nova.rs decides that, so read it there. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { permissionLine } from '../../../packages/apps/installer/src/model';

describe('App Installer permissions', () => {
  it('says which permissions a package is given, exactly as nova.rs gives them', () => {
    const nova = readFileSync(resolve(__dirname, '../../../../geckos/echo/src/services/nova.rs'), 'utf8');
    const block = (from: RegExp) => nova.slice(nova.search(from)).split(/\n(?:\];|\})/)[0];
    const quoted = (s: string) => [...s.matchAll(/^\s+"([a-z.]+)"/gm)].map((m) => m[1]);
    const all = quoted(block(/pub const APPINFO_PERMISSIONS/));
    const privileged = new Set(quoted(block(/pub const PRIVILEGED_APPINFO_PERMISSIONS/)));
    const mapped = new Set(
      block(/pub fn appinfo_permission_to_capability/).split('\n').filter((l) => l.includes('=> Some('))
        .flatMap((l) => [...l.split('=>')[0].matchAll(/"([^"]+)"/g)].map((m) => m[1])),
    );
    expect(all.length).toBeGreaterThan(20);
    for (const permission of all) {
      const line = permissionLine(permission);
      expect(line.name, `${permission} has words`).not.toBe(permission);
      expect(line.allowed, permission).toBe(mapped.has(permission) && !privileged.has(permission));
    }
    expect(permissionLine('filesystem:read')).toEqual(permissionLine('filesystem.read'));
    expect(permissionLine('x.unknown')).toEqual({ name: 'x.unknown', allowed: false });
  });
});
