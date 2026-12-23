// The panes System's and About's rows open: an island each, with room to itself.
import { view } from '@pyxis/app-sdk/duyo';
import '../islands';

for (const [name, card] of [
  ['Settings.Displays', 'Settings.DisplayCard'],
  ['Settings.Access', 'Settings.PrivilegedAccessCard'],
  ['Settings.Permissions', 'Settings.AppPermissionsCard'],
] as const) {
  view({ name, kind: 'pyxis.Control', components: [{ kind: 'pyxis.Control', classes: 'px-pane-body', components: [{ kind: card }] }] }, {});
}
view({ name: 'Settings.Services', kind: 'pyxis.Control', components: [{ kind: 'Settings.ServicesCard' }] }, {});
