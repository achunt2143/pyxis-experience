import {
  ArchiveGlyph, CodeGlyph, DesktopGlyph, DocumentGlyph, DownloadsGlyph, DriveGlyph, FileGlyph,
  FilesGlyph, HomeGlyph, InstallerGlyph, MovieGlyph, MusicGlyph, PictureGlyph,
} from '@pyxis/app-sdk/glyphs';
import { kindOf, PLACES, SYSTEM_PLACES, type FsEntry } from './model';

export const placeGlyphs = {
  home: HomeGlyph, documents: DocumentGlyph, downloads: DownloadsGlyph, pictures: PictureGlyph,
  music: MusicGlyph, videos: MovieGlyph, desktop: DesktopGlyph, root: DriveGlyph,
};

const places = [...PLACES, ...SYSTEM_PLACES];
const kinds = {
  folder: FilesGlyph, image: PictureGlyph, audio: MusicGlyph, video: MovieGlyph,
  code: CodeGlyph, archive: ArchiveGlyph, text: DocumentGlyph, file: FileGlyph,
};
export const entryGlyphs = { ...kinds, ...placeGlyphs, package: InstallerGlyph };

/** Resolve a special place by path. A nested folder named Downloads is still a folder. */
export function entryGlyph(entry: FsEntry): keyof typeof entryGlyphs {
  if (entry.isDirectory) {
    const place = places.find(item => item.path === entry.path);
    return place && Object.hasOwn(placeGlyphs, place.id) ? place.id as keyof typeof placeGlyphs : 'folder';
  }
  return /\.ipk$/i.test(entry.name) ? 'package' : kindOf(entry);
}
