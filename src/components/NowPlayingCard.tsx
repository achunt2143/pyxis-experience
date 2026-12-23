import React, { useEffect, useState } from 'react';
import { Music, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { TileButton, ToolButton } from 'remochi';
import { mediaCommand, positionAt, t, type NowPlaying } from '@pyxis/app-sdk';
import { useAppName } from '../hooks/useAppName';
import './NowPlayingCard.css';

/** How much of the track has played, 0 to 1, moving while it plays; null when it has no end. */
function usePlayed(now: NowPlaying): number | null {
  const [ms, setMs] = useState(() => Date.now());
  const moving = now.status === 'playing' && now.duration !== null;
  useEffect(() => {
    if (!moving) return;
    const id = window.setInterval(() => setMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [moving]);
  return now.duration ? positionAt(now, Math.max(ms, now.updatedAt)) / now.duration : null;
}

/**
 * What is playing, and its controls: in quick settings and on the lock
 * screen. The text is the player's own and drawn as text; the picture is a
 * small `data:` image Echo has already checked.
 *
 * `onOpen` makes the song a button that brings the player forward. The lock
 * screen gives none.
 *
 * For the device suite: `data-now-playing="playing|paused"`, `data-media-verb`.
 */
export const NowPlayingCard: React.FC<{ now: NowPlaying; onOpen?: () => void; className?: string }> = ({
  now,
  onOpen,
  className = '',
}) => {
  const appName = useAppName(now.appId);
  const played = usePlayed(now);
  const playing = now.status === 'playing';
  const by = now.artist || now.album || appName;
  const song = (
    <>
      <span className="px-np-art" aria-hidden="true">
        {now.artwork ? <img src={now.artwork} alt="" /> : <Music size={22} />}
      </span>
      <span className="px-np-text">
        <b title={now.title}>{now.title}</b>
        <span>{by}</span>
      </span>
    </>
  );
  const button = (verb: 'previous' | 'toggle' | 'next', label: string, icon: React.ReactNode, offered: boolean) => (
    <ToolButton size={36} className="px-np-button" data-media-verb={verb} disabled={!offered}
      title={label} aria-label={label} onClick={() => void mediaCommand(verb)}>
      {icon}
    </ToolButton>
  );
  return (
    <section
      className={`px-np ${className}`}
      data-now-playing={playing ? 'playing' : 'paused'}
      aria-label={t('Now playing')}
      // On the lock screen a press anywhere else wakes the password field.
      onPointerDown={(e) => e.stopPropagation()}
    >
      {onOpen ? (
        <TileButton className="px-np-song px-np-open" onClick={onOpen} aria-label={t('Open {app}', { app: appName })}>
          {song}
        </TileButton>
      ) : (
        <div className="px-np-song">{song}</div>
      )}
      <div className="px-np-controls">
        {button('previous', t('Previous'), <SkipBack size={18} />, now.can.includes('previous'))}
        {button('toggle', playing ? t('Pause') : t('Play'), playing ? <Pause size={20} /> : <Play size={20} />,
          now.can.includes(playing ? 'pause' : 'play'))}
        {button('next', t('Next'), <SkipForward size={18} />, now.can.includes('next'))}
      </div>
      {played !== null && <i className="px-np-played" style={{ transform: `scaleX(${played})` }} aria-hidden="true" />}
    </section>
  );
};
