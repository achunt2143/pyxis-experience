/**
 * What the title bar says after the app's name: "Notes · Groceries". The bar
 * and the overview's cards write the app's own name themselves (Evo has it
 * from the shell), so a window gives only what is open in it, or nothing.
 *
 * The document's title is the carrier. Evo takes the first one as "the view is
 * drawn", so until `mountDuyoApp` has published it, a name is only kept.
 */
let detail = '';
let published = false;

const appName = () => document.querySelector<HTMLMetaElement>('meta[name="application-name"]')?.content ?? '';

/** `null` or blank: nothing is open, so the bar shows the app's name alone. */
export function nameWindow(open: string | null | undefined): void {
  detail = open?.replace(/\s+/g, ' ').trim() ?? '';
  if (published && appName()) document.title = detail || appName();
}

/** The view has been painted: publish the name kept so far. */
export function publishWindowName(): void {
  published = true;
  if (!document.title) document.title = detail || appName();
}
