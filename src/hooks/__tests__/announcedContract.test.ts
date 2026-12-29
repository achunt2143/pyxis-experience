import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  NETWORK_IFACE, NETWORK_SIGNALS, POWER_IFACE, POWER_SIGNALS, TIME_IFACE, TIME_SIGNALS,
} from '@pyxis/app-sdk';

/** What echo/src/services/watch.rs announces must be listened for by the same
 *  names, and let through by both of the tables a signal passes. */
const GECKOS = resolve(__dirname, '../../../../geckos');
const file = (path: string) => readFileSync(resolve(GECKOS, path), 'utf8');

describe('announced states', () => {
  it.runIf(existsSync(resolve(GECKOS, 'echo/src/services/watch.rs')))('have one name everywhere', () => {
    const rust = file('echo/src/services/watch.rs') + file('echo/src/services/time.rs');
    const constant = (name: string) => rust.match(new RegExp(`pub const ${name}: &str = "([^"]+)"`))?.[1];
    expect([constant('NETWORK_IFACE'), constant('SIGNAL_STATUS_CHANGED')]).toEqual([NETWORK_IFACE, NETWORK_SIGNALS.statusChanged]);
    expect([constant('POWER_IFACE'), constant('SIGNAL_BATTERY_CHANGED')]).toEqual([POWER_IFACE, POWER_SIGNALS.batteryChanged]);
    expect([constant('TIME_IFACE'), constant('SIGNAL_CLOCK_CHANGED')]).toEqual([TIME_IFACE, TIME_SIGNALS.clockChanged]);

    const policy = file('echo/src/signal_policy.rs');
    const bridge = file('gecko/patches/pyxis/toolkit/actors/PyxisBridgeParent.sys.mjs');
    const table = bridge.slice(bridge.indexOf('const BRIDGE_SIGNALS = {'));
    for (const [service, signal, capability] of [
      ['network', NETWORK_SIGNALS.statusChanged, '"network:read"'],
      ['power', POWER_SIGNALS.batteryChanged, 'null'],
      ['time', TIME_SIGNALS.clockChanged, 'null'],
    ]) {
      expect(policy).toMatch(new RegExp(`\\("${service}", [^)]*"${signal}"`));
      const block = table.slice(table.indexOf(`\n  ${service}: {`));
      expect(block.slice(0, block.indexOf('\n  },'))).toContain(`${signal}: ${capability},`);
    }
  });
});
