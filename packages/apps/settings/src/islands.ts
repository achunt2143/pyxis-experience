// Settings' adapted kinds, collected into Settings' own pack (registerIsland.ts).
import { adaptIsland } from '@pyxis/app-sdk/duyo';
import {
  AppPermissionsCard,
  DisplayCard,
  NetworkConfigCard,
  PowerBrightnessCard,
  PrivilegedAccessCard,
  Scrubber,
  ServicesCard,
  StorageCard,
  WallpaperGrid,
  WallpaperPreview,
  ZoneList,
} from './IslandViews';
import { registerIsland } from './registerIsland';

type Props = Record<string, unknown>;

export const wallpaperGridEntry = adaptIsland({
  name: 'Settings.WallpaperGrid',
  component: WallpaperGrid,
  published: { wallpaper: 'daylight', motion: 'flow', pinned: null },
  events: { onPick: '' },
  props: (node): Props => ({
    wallpaper: node.get('wallpaper'),
    motion: node.get('motion'),
    pinned: node.get('pinned'),
    onPick: (id: string) => node['doPick']({ id }),
  }),

});

export const wallpaperPreviewEntry = adaptIsland({
  name: 'Settings.WallpaperPreview',
  component: WallpaperPreview,
  published: { wallpaper: 'daylight', motion: 'flow', time: null, label: '', pill: '' },
  props: (node): Props => ({
    wallpaper: node.get('wallpaper'),
    motion: node.get('motion'),
    time: node.get('time'),
    label: node.get('label'),
    pill: node.get('pill'),
  }),

});

export const scrubberEntry = adaptIsland({
  name: 'Settings.Scrubber',
  component: Scrubber,
  published: { shownMinutes: 0, scrubbing: false, pinned: null, hour24: false },
  events: { onScrub: '' },
  props: (node): Props => ({
    shownMinutes: node.get('shownMinutes'),
    scrubbing: node.get('scrubbing'),
    pinned: node.get('pinned'),
    hour24: node.get('hour24'),
    onScrub: (minutes: number | null) => node['doScrub']({ minutes }),
  }),

});

export const zoneListEntry = adaptIsland({
  name: 'Settings.ZoneList',
  component: ZoneList,
  published: { results: [], loading: true, emptyText: '', grouped: true, currentZone: '', pending: null },
  events: { onChoose: '' },
  props: (node): Props => ({
    results: node.get('results'),
    loading: node.get('loading'),
    emptyText: node.get('emptyText'),
    grouped: node.get('grouped'),
    currentZone: node.get('currentZone'),
    pending: node.get('pending'),
    onChoose: (id: string) => node['doChoose']({ id }),
  }),

});

export const privilegedAccessCardEntry = adaptIsland({
  name: 'Settings.PrivilegedAccessCard',
  component: PrivilegedAccessCard,
  published: {},
  props: (): Props => ({}),
});

export const appPermissionsCardEntry = adaptIsland({
  name: 'Settings.AppPermissionsCard',
  component: AppPermissionsCard,
  published: {},
  props: (): Props => ({}),
});

export const displayCardEntry = adaptIsland({
  name: 'Settings.DisplayCard',
  component: DisplayCard,
  published: {},
  props: (): Props => ({}),
});

export const powerBrightnessCardEntry = adaptIsland({
  name: 'Settings.PowerBrightnessCard',
  component: PowerBrightnessCard,
  published: {},
  events: { onReset: '' },
  props: (node): Props => ({ onReset: (run: () => void) => node['doReset']({ run }) }),
});

export const networkConfigCardEntry = adaptIsland({
  name: 'Settings.NetworkConfigCard',
  component: NetworkConfigCard,
  published: {},
  props: (): Props => ({}),
});

export const storageCardEntry = adaptIsland({
  name: 'Settings.StorageCard',
  component: StorageCard,
  published: { revision: 0 },
  props: (node): Props => ({ revision: node.get('revision') }),
});

export const servicesCardEntry = adaptIsland({
  name: 'Settings.ServicesCard',
  component: ServicesCard,
  published: {},
  props: (): Props => ({}),
});

for (const entry of [
  wallpaperGridEntry,
  wallpaperPreviewEntry,
  scrubberEntry,
  zoneListEntry,
  privilegedAccessCardEntry,
  appPermissionsCardEntry,
  displayCardEntry,
  powerBrightnessCardEntry,
  networkConfigCardEntry,
  storageCardEntry,
  servicesCardEntry,
]) {
  registerIsland(entry);
}
