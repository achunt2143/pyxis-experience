import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Button, Dialog, Header, Input, Item, Label, Repanel, ThemeWrapper } from 'remochi';
import { shellTint } from '@pyxis/app-sdk/identity';
import { DynamicWallpaper, localMinutes } from '@pyxis/app-sdk/wallpaper';
import { t, tn } from '@pyxis/app-sdk/words';
import {
  SITES, addressFrom, bookmarkCount, dayOf, domain, greetingAt, initial, isWeb, nameOf, openTabFor, pageCount,
  paletteOf, plain, plainLook, suggestionsFor, tabState, when,
  type Look, type Page, type Suggestion, type Tab, type VelaBridge, type VelaState, type Visit,
} from './model';

const NOTHING: VelaState = { tabs: [], bookmarks: SITES, history: [], historyCount: 0 };
const AN_ADDRESS = 'https://example.com';
/**
 * Who else hears that something changed: Vela's bridge takes one listener.
 * Not a DOM event, which throws while the page is kept for the Back button.
 */
const alsoTold = new Set<() => void>();
type Place = 'sites' | 'bookmarks' | 'history';

/** What Vela knows, kept current. `bridge` is null where Vela tells nothing. */
function useVela() {
  const [bridge, setBridge] = useState<VelaBridge | null>(() => window.pyxisStart ?? null);
  const [data, setData] = useState<VelaState | null>(null);
  const known = useRef(false);
  const refresh = useCallback(async () => {
    if (!bridge) return;
    try {
      const next = await bridge.getState();
      known.current = true;
      setData(next);
    } catch {
      // A private window, or a Vela without this. Once known, keep what is on screen.
      if (!known.current) setBridge(null);
    }
  }, [bridge]);
  useEffect(() => {
    if (!bridge) return undefined;
    let stale = false;
    bridge.onChange(() => { alsoTold.forEach((tell) => tell()); if (document.hidden) stale = true; else void refresh(); });
    const shown = () => { if (!document.hidden && stale) { stale = false; void refresh(); } };
    document.addEventListener('visibilitychange', shown);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first read, and it is asynchronous
    void refresh();
    return () => document.removeEventListener('visibilitychange', shown);
  }, [bridge, refresh]);
  return { bridge: data ? bridge : null, data: data ?? NOTHING, refresh };
}

/**
 * How the desktop looks, live. Vela has it ready before the page runs, so the
 * first frame is right. (Never localStorage here: reading it waits on the
 * disk, and on a busy one the page stayed blank for seconds.)
 */
function useLook(): Look {
  const [look, setLook] = useState<Look>(() => ({ ...plainLook(), ...window.pyxisStart?.look }));
  useEffect(() => {
    let last = '';
    const read = () => window.pyxisStart?.getLook().then((next) => {
      const text = JSON.stringify(next);
      if (text === last) return;
      last = text;
      setLook(next);
    }, () => { /* a private window: stays plain */ });
    void read();
    // Shown again, by its tab or by Back: a page kept for Back hears nothing.
    const shown = () => { if (!document.hidden) void read(); };
    alsoTold.add(read);
    document.addEventListener('visibilitychange', shown);
    window.addEventListener('pageshow', shown);
    return () => {
      alsoTold.delete(read);
      document.removeEventListener('visibilitychange', shown);
      window.removeEventListener('pageshow', shown);
    };
  }, []);
  return look;
}

/** The time, told again each minute. */
function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow((was) => {
      const next = new Date();
      return next.getMinutes() === was.getMinutes() && next.getHours() === was.getHours() ? was : next;
    }), 5000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const read = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    return () => { window.removeEventListener('online', read); window.removeEventListener('offline', read); };
  }, []);
  return online;
}

interface LinkProps { url: string; tabs: Tab[]; onSwitch: (tab: Tab) => void; label?: string; children: React.ReactNode }
/** A real link around a remochi Item. Open already in a tab, a plain click shows that tab. */
function PageLink({ url, tabs, onSwitch, label, children }: LinkProps) {
  return (
    <a className="st-link" href={isWeb(url) ? url : undefined} title={url} aria-label={label} onClick={(e) => {
      const tab = openTabFor(tabs, url);
      if (!tab || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      onSwitch(tab);
    }}>{children}</a>
  );
}

interface SearchProps { bridge: VelaBridge | null; data: VelaState; now: number; onSwitch: (tab: Tab) => void }
function Search({ bridge, data, now, onSwitch }: SearchProps) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const id = useId();
  const options = bridge && open ? suggestionsFor(text, data, now) : [];
  const chosen = picked !== null && picked < options.length ? picked : options.findIndex((o) => o.first);
  const go = (option: Suggestion) => {
    setOpen(false);
    if (option.tab) onSwitch(option.tab);
    else location.assign(option.url);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape' && options.length) { e.preventDefault(); setOpen(false); }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!options.length) setOpen(true);
    else setPicked((chosen + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
  };
  return (
    <search className="st-search">
      <form action="https://duckduckgo.com/" method="get" onSubmit={(e) => {
        const option = options[chosen];
        const address = addressFrom(text);
        if (!text.trim() || option || address) e.preventDefault();
        if (option) go(option);
        else if (address) location.assign(address);
      }}>
        <Input name="q" type="text" autoFocus autoComplete="off" spellCheck={false} value={text}
          placeholder={t('Search or enter an address')} aria-label={t('Search or enter an address')}
          role="combobox" aria-autocomplete="list" aria-expanded={options.length > 0} aria-controls={`${id}-list`}
          aria-activedescendant={options.length ? `${id}-${chosen}` : undefined}
          onChange={(e) => { setText(e.target.value); setPicked(null); setOpen(true); }}
          onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={keys} />
        <Button htmlType="submit">{t('Go')}</Button>
      </form>
      <div className="st-suggest mochi-navigation" id={`${id}-list`} role="listbox" aria-label={t('Suggestions')} hidden={!options.length}
        onMouseDown={(e) => e.preventDefault() /* keep the keyboard in the field */}>
        {options.map((o, i) => (
          <Item key={`${o.kind} ${o.url}`} id={`${id}-${i}`} role="option" tabIndex={-1} variant="compact" selected={i === chosen}
            title={o.title} subtitle={o.sub} rightContent={o.kind || undefined} onClick={() => go(o)} />
        ))}
      </div>
    </search>
  );
}

interface NewBookmarkProps { onSave: (page: Page) => Promise<string | null>; onCancel: () => void }
function NewBookmark({ onSave, onCancel }: NewBookmarkProps) {
  const id = useId();
  const [error, setError] = useState('');
  const title = useRef<HTMLInputElement>(null);
  const address = useRef<HTMLInputElement>(null);
  const save = async () => {
    const url = addressFrom(address.current!.value);
    const problem = url
      ? await onSave({ url, title: title.current!.value.trim() || domain(url) })
      : t('Enter an address such as https://example.com or localhost:3000.');
    if (!problem) return;
    setError(problem);
    address.current?.focus();
  };
  return (
    <form className="st-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="st-scroll">
        <label htmlFor={`${id}-title`}>{t('Title')}</label>
        <Input ref={title} id={`${id}-title`} type="text" autoComplete="off" placeholder={t('The site’s name if left empty')} />
        <label htmlFor={`${id}-url`}>{t('Address')}</label>
        <Input ref={address} id={`${id}-url`} type="text" autoFocus autoComplete="off" spellCheck={false} placeholder={AN_ADDRESS}
          data-new-address aria-invalid={error ? true : undefined} aria-describedby={`${id}-error`} onChange={() => setError('')} />
        <p className="st-error" id={`${id}-error`} role="alert">{error}</p>
      </div>
      <footer>
        <Button onClick={onCancel}>{t('Cancel')}</Button>
        <Button type="affirmative" htmlType="submit">{t('Save Bookmark')}</Button>
      </footer>
    </form>
  );
}

export function StartPage() {
  const { bridge, data, refresh } = useVela();
  const minute = useMinute();
  const online = useOnline();
  const [place, setPlace] = useState<Place>('sites');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState('');
  const front = useRef<HTMLDivElement>(null);
  const { tabs, bookmarks, history, historyCount } = data;
  const now = minute.getTime();
  const look = useLook();
  const clock = localMinutes(now, look.utcOffsetMinutes);
  const hour = Math.floor(clock / 60);

  const show = (next: Place) => { setPlace(next); setAdding(false); setEditing(false); };
  const switchTo = (tab: Tab) => { bridge?.switchToTab(tab.id).then((found) => { if (!found) void refresh(); }, refresh); };
  const closeForm = () => {
    setAdding(false);
    requestAnimationFrame(() => front.current?.querySelector<HTMLElement>('[data-add]')?.focus());
  };
  const save = async (page: Page): Promise<string | null> => {
    try {
      const result = await bridge!.addBookmark(page);
      if (!result.added) return result.reason === 'exists' ? t('That address is in your bookmarks already.') : t('Vela can’t bookmark that address.');
    } catch {
      return t('The bookmark wasn’t saved. Try again.');
    }
    setSaid(t('Bookmark saved'));
    await refresh();
    closeForm();
    return null;
  };
  const remove = async (page: Page, button: HTMLElement) => {
    // The row goes, and the keyboard with it, unless it moves to the next one.
    const all = [...front.current!.querySelectorAll<HTMLElement>('[data-remove]')];
    const at = all.indexOf(button);
    const next = all[at + 1] ?? all[at - 1] ?? front.current!.querySelector<HTMLElement>('[role=heading]');
    try {
      await (place === 'history' ? bridge!.removeFromHistory(page.url) : bridge!.removeBookmark(page.url));
      setSaid(t('{name} removed', { name: nameOf(page) }));
      next?.focus();
    } finally {
      await refresh();
    }
  };
  const clear = async () => {
    try {
      await bridge!.clearHistory();
      setSaid(t('History cleared'));
    } catch {
      setSaid(t('The history wasn’t cleared'));
    }
    await refresh();
  };

  /** A row to open or, while editing, to remove. */
  const row = (page: Page, right: string, icon?: string) => {
    const item = (extra?: React.ReactNode) => (
      <Item icon={icon} title={nameOf(page)} subtitle={plain(page.url)} hoverable={!editing}
        rightContent={right || extra ? <>{right}{extra}</> : undefined} />
    );
    if (!editing) return <li key={page.url}><PageLink url={page.url} tabs={tabs} onSwitch={switchTo}>{item()}</PageLink></li>;
    return (
      <li key={page.url}>
        {item(<Button type="warning" data-remove aria-label={t('Remove {name}', { name: nameOf(page) })}
          onClick={(e) => void remove(page, e.currentTarget)}>{t('Remove')}</Button>)}
      </li>
    );
  };
  const editButton = <Button type={editing ? 'blue' : 'normal'} data-edit onClick={() => setEditing(!editing)}>{editing ? t('Done') : t('Edit')}</Button>;
  const latest = history[0];
  const days = ([['today', t('Today')], ['yesterday', t('Yesterday')], ['earlier', t('Earlier')]] as const)
    .map(([day, name]) => ({ name, pages: history.filter((h: Visit) => dayOf(h.visitedAt, now) === day) }))
    .filter((d) => d.pages.length);

  const PLACES: { id: Place; name: string; sub: string }[] = [
    { id: 'sites', name: t('Top Sites'), sub: tn(bookmarks.length, { one: '{count} site', other: '{count} sites' }) },
    { id: 'bookmarks', name: t('Bookmarks'), sub: bookmarks.length ? bookmarkCount(bookmarks.length) : t('None yet') },
    { id: 'history', name: t('History'), sub: latest
      ? t('{pages}, last {when}', { pages: pageCount(historyCount), when: when(latest.visitedAt, now) }) : t('No visits') },
  ];

  let title: string, sub: string, body: React.ReactNode, foot: React.ReactNode = null;
  if (adding) {
    title = t('New Bookmark');
    sub = t('It shows in Top Sites too');
  } else if (place === 'sites') {
    title = t('Top Sites');
    sub = bridge ? t('Your bookmarks, newest first') : t('Places to start');
    body = (
      <ul className="st-tiles">
        {bookmarks.map((b) => {
          const open = Boolean(openTabFor(tabs, b.url));
          const params = { name: nameOf(b), domain: domain(b.url) };
          return (
            <li key={b.url}>
              <PageLink url={b.url} tabs={tabs} onSwitch={switchTo}
                label={open ? t('{name} ({domain}), open in a tab', params) : t('{name} ({domain})', params)}>
                <Item variant="detailed" selected={open} icon={initial(b)} title={nameOf(b)}
                  subtitle={open ? t('Open in a tab') : domain(b.url)} />
              </PageLink>
            </li>
          );
        })}
        {bridge && (
          <li>
            <Item variant="detailed" className="st-add" data-add icon="+" title={t('Add Site')} subtitle={t('Kept in bookmarks')} onClick={() => setAdding(true)} />
          </li>
        )}
      </ul>
    );
  } else if (place === 'bookmarks') {
    title = t('Bookmarks');
    sub = bookmarks.length ? t('{bookmarks}, newest first', { bookmarks: bookmarkCount(bookmarks.length) }) : t('None yet');
    body = bookmarks.length
      ? <ul className="st-list mochi-navigation">{bookmarks.map((b) => row(b, openTabFor(tabs, b.url) ? t('In a tab') : '', initial(b)))}</ul>
      : <p className="st-empty">{t('Press Ctrl D on a page to keep it here, or add an address below.')}</p>;
    foot = <><Button data-add onClick={() => setAdding(true)}>{t('New Bookmark')}</Button>{bookmarks.length > 0 && editButton}</>;
  } else {
    title = t('History');
    sub = !history.length ? t('No visits')
      : historyCount > history.length
        ? t('The newest {shown} of {total} pages. Ctrl H shows them all.', { shown: history.length, total: historyCount.toLocaleString('en-US') })
        : t('{pages}, newest first', { pages: pageCount(historyCount) });
    body = history.length ? days.map((d) => (
      <section key={d.name}>
        <Label as="h2">{d.name}</Label>
        <ul className="st-list mochi-navigation">{d.pages.map((h) => row(h, when(h.visitedAt, now)))}</ul>
      </section>
    )) : <p className="st-empty">{t('Pages you visit are listed here, newest first.')}</p>;
    if (history.length) foot = <>{editButton}<Button data-clear onClick={() => setAsking(true)}>{t('Clear History')}</Button></>;
  }

  const tint = shellTint(paletteOf(look, now), look.theme);
  const sky = { '--sky': tint.mean, '--sky-ink': tint.ink, '--sky-shadow': tint.inkShadow };
  return (
    <ThemeWrapper theme={look.theme} className="st" style={sky as React.CSSProperties}>
      <div className="st-sky" aria-hidden="true">
        <DynamicWallpaper preview wallpaper={look.wallpaper} time={look.pinnedTime ?? Math.floor(clock)} location={look.location}
          motion={look.motion} animationMode={look.animations} style={{ background: tint.mean }} />
      </div>
      <main className={bridge ? undefined : 'st-only'}>
        <div className="st-time">
          <div className="st-clock">
            {`${hour % 12 || 12}:${String(Math.floor(clock % 60)).padStart(2, '0')}`}<small>{hour < 12 ? t('AM') : t('PM')}</small>
          </div>
          <p>{greetingAt(hour)}</p>
        </div>
        <Search bridge={bridge} data={data} now={now} onSwitch={switchTo} />

        {bridge && (
          <Repanel className="st-places" handle={false} width="auto">
            <Header content={t('Vela')} />
            <p className="st-note" data-tabs-open>
              {!online ? t('Offline, pages may not load') : tn(tabs.length, { one: '{count} tab open', other: '{count} tabs open' })}
            </p>
            <div className="st-scroll">
              <nav className="st-list mochi-navigation" aria-label={t('Places')}>
                {PLACES.map((p, i) => (
                  <Item key={p.id} data-place={p.id} variant="compact" icon={`0${i + 1}`} title={p.name} subtitle={p.sub} selected={place === p.id} onClick={() => show(p.id)} />
                ))}
              </nav>
              {tabs.length > 0 && (
                <section>
                  <Label as="h2">{t('Open tabs')}</Label>
                  <div className="st-list st-tabs mochi-navigation">
                    {tabs.map((tab) => {
                      const params = { name: nameOf(tab), domain: domain(tab.url), state: tabState(tab) };
                      return (
                        <Item key={tab.id} data-tab={tab.id} variant="compact" title={nameOf(tab)} subtitle={params.domain}
                          aria-label={params.state ? t('Show {name} ({domain}), {state}', params) : t('Show {name} ({domain})', params)}
                          icon={/^data:image\//.test(tab.icon ?? '') ? <img src={tab.icon} alt="" /> : params.domain.charAt(0).toUpperCase()}
                          rightContent={params.state ? <span className={tab.failed ? 'st-error' : undefined}>{params.state}</span> : undefined}
                          onClick={() => switchTo(tab)} />
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          </Repanel>
        )}

        <Repanel key={adding ? 'add' : place} ref={front} className="st-front" handle={false} width="auto">
          <Header content={title} role="heading" aria-level={1} tabIndex={-1} />
          <p className="st-note">{sub}</p>
          {adding ? <NewBookmark onSave={save} onCancel={closeForm} /> : <><div className="st-scroll">{body}</div>{foot && <footer>{foot}</footer>}</>}
        </Repanel>
      </main>
      <Dialog isOpen={asking} onClose={() => setAsking(false)} type="confirm" title={t('Clear browsing history?')}
        cancelText={t('Cancel')} confirmText={t('Clear History')} confirmType="warning" onConfirm={() => void clear()}>
        {t('This removes everything in Vela’s history ({pages}). It can’t be undone. Your bookmarks stay.', { pages: pageCount(historyCount) })}
      </Dialog>
      <p className="st-said" role="status">{said}</p>
    </ThemeWrapper>
  );
}
