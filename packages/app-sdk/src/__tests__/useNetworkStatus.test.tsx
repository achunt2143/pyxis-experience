import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import echoClient from '../EchoClient';
import { useBatteryStatus, useNetworkStatus } from '../useEcho';

const offline = { connected: false, type: 'none', ssid: '' };
const online = { connected: true, type: 'wifi', ssid: 'Home' };
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

/** Echo: what it answers, and a way to announce. */
const ask = vi.fn<() => Promise<unknown>>();
let heard: Map<string, (data: unknown) => void>;
const announce = (signal: string, data: unknown) => act(async () => { heard.get(signal)?.(data); });

describe('the states Echo announces', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    ask.mockReset();
    heard = new Map();
    vi.spyOn(echoClient, 'callMethodStrict').mockImplementation(() => ask());
    vi.spyOn(echoClient, 'onSignal').mockImplementation((iface, signal, callback) => {
      heard.set(`${iface}.${signal}`, callback);
      return () => { heard.delete(`${iface}.${signal}`); };
    });
  });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it('shows a connection and its loss as they are announced, without asking', async () => {
    ask.mockResolvedValue(offline);
    const { result } = renderHook(() => useNetworkStatus());
    await pass(0);
    expect(result.current).toEqual(offline);
    await announce('org.pyxis.network.StatusChanged', online);
    expect(result.current).toEqual(online);
    await announce('org.pyxis.network.StatusChanged', offline);
    expect(result.current).toEqual(offline);
    expect(ask).toHaveBeenCalledTimes(1);
    await announce('org.pyxis.network.StatusChanged', { nonsense: 1 });
    expect(result.current).toEqual(offline);
  });

  it('asks again soon while there is no connection, and rarely once there is', async () => {
    ask.mockResolvedValueOnce(offline).mockResolvedValue(online);
    const { result } = renderHook(() => useNetworkStatus());
    await pass(3_000);
    expect(result.current).toEqual(online);
    // The timer that was already running, then every half minute.
    await pass(3_000);
    const asked = ask.mock.calls.length;
    await pass(29_000);
    expect(ask).toHaveBeenCalledTimes(asked);
    await pass(1_000);
    expect(ask).toHaveBeenCalledTimes(asked + 1);
  });

  it('is not held up by an answer that never comes, nor by a failed one', async () => {
    ask.mockReturnValueOnce(new Promise(() => {})).mockRejectedValueOnce(new Error('no Echo')).mockResolvedValue(online);
    const { result, unmount } = renderHook(() => useNetworkStatus());
    await pass(3_000);
    expect(result.current).toBeNull();
    await pass(3_000);
    expect(result.current).toEqual(online);
    unmount();
    const asked = ask.mock.calls.length;
    await pass(60_000);
    expect(ask).toHaveBeenCalledTimes(asked);
    expect(heard.size).toBe(0);
  });

  it('keeps the announcement when an older answer arrives after it', async () => {
    let answer: (v: unknown) => void = () => {};
    ask.mockReturnValueOnce(new Promise((r) => { answer = r; }));
    const { result } = renderHook(() => useNetworkStatus());
    await announce('org.pyxis.network.StatusChanged', online);
    await act(async () => { answer(offline); });
    expect(result.current).toEqual(online);
  });

  it('shows a charger the moment it is plugged in', async () => {
    ask.mockResolvedValue({ present: true, level: 80, charging: false });
    const { result } = renderHook(() => useBatteryStatus());
    await pass(0);
    expect(result.current).toMatchObject({ level: 80, charging: false });
    await announce('org.pyxis.power.BatteryChanged', { present: true, level: 80, charging: true });
    expect(result.current).toMatchObject({ present: true, level: 80, charging: true });
  });
});
