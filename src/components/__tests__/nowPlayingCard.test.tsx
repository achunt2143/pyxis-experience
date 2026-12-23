import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MEDIA_IFACE, echoClient, type NowPlaying } from '@pyxis/app-sdk';
import { NowPlayingCard } from '../NowPlayingCard';

vi.mock('../../hooks/useApps', () => {
  const value = { apps: [{ id: 'org.pyxis.jukie', name: 'Jukie' }] };
  return { useApps: () => value };
});

const now: NowPlaying = {
  appId: 'org.pyxis.jukie', title: 'Velvet <b>Song</b>', artist: 'Aurora Lane', album: 'Orbit Hours', artwork: null,
  duration: 200, position: 50, rate: 1, status: 'paused', can: ['play', 'pause', 'next'], updatedAt: 0,
};

afterEach(() => vi.restoreAllMocks());

describe('the now playing card', () => {
  it('draws what the player says as text, and how far it has got', () => {
    const { container } = render(<NowPlayingCard now={now} />);
    expect(screen.getByText('Velvet <b>Song</b>')).toBeTruthy();
    expect(screen.getByText('Aurora Lane')).toBeTruthy();
    expect((container.querySelector('.px-np-played') as HTMLElement).style.transform).toBe('scaleX(0.25)');
    // No way into the app from a locked screen.
    expect(screen.queryByRole('button', { name: 'Open Jukie' })).toBeNull();
  });

  it('asks for play or pause, and offers only what the player does', async () => {
    const call = vi.spyOn(echoClient, 'callMethod').mockResolvedValue({ success: true });
    render(<NowPlayingCard now={now} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await waitFor(() => expect(call).toHaveBeenCalledWith('media', MEDIA_IFACE, 'command', { verb: 'toggle', position: undefined }));
    expect((screen.getByRole('button', { name: 'Previous' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('opens the player, and a press on it is not a press on what is behind', () => {
    const open = vi.fn();
    const behind = vi.fn();
    render(<div onPointerDown={behind}><NowPlayingCard now={{ ...now, artist: '', album: '' }} onOpen={open} /></div>);
    const song = screen.getByRole('button', { name: 'Open Jukie' });
    // With no artist or album, the app's name says where the sound is from.
    expect(song.textContent).toContain('Jukie');
    act(() => {
      fireEvent.pointerDown(song);
      fireEvent.click(song);
    });
    expect(open).toHaveBeenCalledOnce();
    expect(behind).not.toHaveBeenCalled();
  });
});
