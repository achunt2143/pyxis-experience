import { forwardRef, type ReactNode } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react';

// Draw on the same grid as Vela. The second plane uses the glyph's own
// ink, so the fold or stack survives changes of wallpaper and accent.
function glyph(name: string, drawing: ReactNode): LucideIcon {
  const Graphic = forwardRef<SVGSVGElement, LucideProps>(
    ({ size = 24, color = 'currentColor', strokeWidth = 1.85, absoluteStrokeWidth, ...props }, ref) => (
      <svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill="none"
        stroke={color} strokeWidth={absoluteStrokeWidth ? Number(strokeWidth) * 24 / Number(size) : strokeWidth}
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
        {drawing}
      </svg>
    )
  );
  Graphic.displayName = name;
  return Graphic;
}

const wash = { fill: 'currentColor', fillOpacity: 0.23 };

export const AppsGlyph = glyph('Apps', <>
  {[3, 14].flatMap(x => [3, 14].map(y =>
    <path key={x + '-' + y} transform={`translate(${x} ${y})`} {...wash}
      d="M3 0H6.3Q7 0 7 .7V4Q7 7 4 7H3Q0 7 0 4V3Q0 0 3 0Z" />
  ))}
</>);

export const CardsGlyph = glyph('Cards', <>
  <path d="M4.5 16.5A3 3 0 0 1 2 13.6V7a4 4 0 0 1 4-4h10v2" />
  <path {...wash} d="M11 7.5h10.5V17a4 4 0 0 1-4 4H11a4 4 0 0 1-4-4v-5.5a4 4 0 0 1 4-4Z" />
</>);

export const TerminalGlyph = glyph('Terminal', <>
  <path d="m4 5 7 7-7 7" strokeWidth={2.4} />
  <path d="M12 19h8" strokeWidth={2.4} />
</>);

export const FilesGlyph = glyph('Files', <>
  <path d="M2.5 16V7a3 3 0 0 1 3-3h4l2.7 3H18a2 2 0 0 1 2 2v1" />
  <path {...wash} d="M3 18.5 4.5 12a2 2 0 0 1 2-1.6H22l-1.5 7a3.4 3.4 0 0 1-3.4 2.6H5a2.5 2.5 0 0 1-2.5-2.5V16" />
</>);

export const NotesGlyph = glyph('Notes', <>
  <path {...wash} d="M4 7a4 4 0 0 1 4-4h12v11l-7 7H8a4 4 0 0 1-4-4Z" />
  <path d="M13 21v-4a3 3 0 0 1 3-3h4M8 8h8M8 12h4" />
</>);

export const ContactsGlyph = glyph('Contacts', <>
  <circle {...wash} cx="10" cy="8" r="4" />
  <path {...wash} d="M3 19c0-3 3.2-5 7-5s7 2 7 5q0 1-1 1H4q-1 0-1-1Z" />
  <path d="M16.5 4.5a3.6 3.6 0 0 1 0 7M19 14q3 1.3 3 5" />
</>);

export const TasksGlyph = glyph('Tasks', <>
  <path {...wash} d="M18 12v4a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5h6" />
  <path strokeWidth={2.5} d="m8 11 3.5 3.5L21 4" />
</>);

export const SettingsGlyph = glyph('Settings', <>
  <path d="M3 7h3m6 0h9M3 17h9m6 0h3" />
  <circle {...wash} cx="9" cy="7" r="3" />
  <circle {...wash} cx="15" cy="17" r="3" />
</>);

export const InstallerGlyph = glyph('Installer', <>
  <path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5Z" />
  <path {...wash} d="m3 7.5 9 4.5v9l-9-4.5Z" />
  <path d="m12 12 9-4.5M7.5 5.3 16.5 10v3" />
</>);

export const SetupGlyph = glyph('Setup', <>
  <path {...wash} d="M3 13h18v4a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
  <path d="M12 2v8m-4-4 4 4 4-4M7 17h2" />
</>);

// Places and documents. A paper fold, an open folder and a download tray
// have distinct silhouettes even at the 16 px size used in sidebars.
export const HomeGlyph = glyph('Home', <>
  <path {...wash} d="M3.5 10.5 12 3l8.5 7.5V17a4 4 0 0 1-4 4H7.5a4 4 0 0 1-4-4Z" />
  <path d="M9.5 21v-5a2.5 2.5 0 0 1 5 0v5" />
</>);

const paper = <>
  <path d="M4 7a4 4 0 0 1 4-4h6l6 6v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Z" />
  <path {...wash} d="M14 3v4a2 2 0 0 0 2 2h4Z" />
</>;
export const FileGlyph = glyph('File', paper);
export const DocumentGlyph = glyph('Document', <>
  {paper}
  <path d="M8 12h8m-8 4h5" />
</>);
export const DownloadsGlyph = glyph('Downloads', <>
  <path d="M12 3v11m-5-5 5 5 5-5" />
  <path {...wash} d="M3 15v2a4 4 0 0 0 4 4h10a4 4 0 0 0 4-4v-2" />
</>);
export const PictureGlyph = glyph('Picture', <>
  <path d="M3 9a5 5 0 0 1 5-5h13v11a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Z" />
  <circle cx="8" cy="9" r="1.6" fill="currentColor" stroke="none" />
  <path {...wash} d="m4 18 5-5 2.5 2.5L17 10l4 4v1a5 5 0 0 1-5 5H8a5 5 0 0 1-4-2Z" />
</>);
export const MusicGlyph = glyph('Music', <>
  <path d="M9 18V6l11-3v12M9 10l11-3" />
  <ellipse {...wash} cx="6" cy="18" rx="3" ry="2.5" />
  <ellipse {...wash} cx="17" cy="15" rx="3" ry="2.5" />
</>);
export const MovieGlyph = glyph('Movie', <>
  <path d="M3 9a5 5 0 0 1 5-5h13v11a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Z" />
  <path {...wash} d="m10 8 6 4-6 4Z" />
</>);
export const DesktopGlyph = glyph('Desktop', <>
  <path {...wash} d="M2.5 8a4 4 0 0 1 4-4h15v9a4 4 0 0 1-4 4h-11a4 4 0 0 1-4-4Z" />
  <path d="M12 17v4m-4 0h8" />
</>);
export const DriveGlyph = glyph('Drive', <>
  <path d="m3 15 2.5-9A3 3 0 0 1 8.4 4h7.2a3 3 0 0 1 2.9 2l2.5 9" />
  <rect {...wash} x="3" y="13" width="18" height="7" rx="3.5" />
  <path d="M7 16.5h2" />
</>);
export const CodeGlyph = glyph('Code', <path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16" />);
export const ArchiveGlyph = glyph('Archive', <>
  <path d="M4 9v8a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4V9M10 13h4" />
  <path {...wash} d="M3 6a3 3 0 0 1 3-3h15v3a3 3 0 0 1-3 3H3Z" />
</>);

// Settings and list navigation. Fill only the second plane. Selected rows
// supply the foreground, including high contrast and inverted themes.
export const AppearanceGlyph = glyph('Appearance', <>
  <circle cx="12" cy="12" r="9" />
  <path fill="currentColor" fillOpacity=".5" d="M12 3a9 9 0 0 0 0 18Z" />
</>);
export const SoundGlyph = glyph('Sound', <>
  <path {...wash} d="M3 9h4l5-5v16l-5-5H3Z" />
  <path d="M16 9q3 3 0 6m3-9q6 6 0 12" />
</>);
export const AccessGlyph = glyph('Accessibility', <>
  <circle {...wash} cx="12" cy="5" r="2.4" />
  <path d="M3 9q9 3 18 0m-9 2v3m-5 7 5-7 5 7" />
</>);
export const WifiGlyph = glyph('Wi-Fi', <>
  <path d="M2 8a15.5 15.5 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-11 4a6 6 0 0 1 8 0" />
  <circle cx="12" cy="19.5" r="1.7" fill="currentColor" stroke="none" />
</>);
export const ClockGlyph = glyph('Clock', <>
  <circle cx="12" cy="12" r="9" />
  <path {...wash} d="M12 6v6l5 2.5" />
</>);
export const PersonGlyph = glyph('Person', <>
  <circle {...wash} cx="12" cy="7.5" r="4.5" />
  <path {...wash} d="M4 20c0-3.5 3.6-5.5 8-5.5s8 2 8 5.5Z" />
</>);
export const SystemGlyph = glyph('System', <>
  <rect x="5" y="5" width="14" height="14" rx="4" />
  <path d="M9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3" />
  <rect {...wash} x="9" y="9" width="6" height="6" rx="1.5" />
</>);
export const UpdatesGlyph = glyph('Updates', <>
  <path d="M20 10a8.2 8.2 0 1 0-1 6M20 4v6h-6" />
  <path d="M12 10v6m-2.5-2.5L12 16l2.5-2.5" />
</>);
export const InfoGlyph = glyph('Information', <>
  <circle {...wash} cx="12" cy="12" r="9" />
  <path d="M10.5 11.5H12V17m-2 0h4" />
  <circle cx="12" cy="7.5" r="1.3" fill="currentColor" stroke="none" />
</>);
export const CalendarGlyph = glyph('Calendar', <>
  <rect x="3" y="5" width="18" height="16" rx="4" />
  <path d="M8 3v4m8-4v4M3 10h18" />
  <rect {...wash} x="7" y="13.5" width="3.5" height="3.5" rx="1" />
</>);
export const InboxGlyph = glyph('Inbox', <>
  <path d="M3 13 6 5h12l3 8" />
  <path {...wash} d="M3 13h5a4 4 0 0 0 8 0h5v3a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
</>);
export const WorkGlyph = glyph('Work', <>
  <rect x="3" y="7" width="18" height="14" rx="4" />
  <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12q9 4 18 0M12 13v3" />
</>);
export const ShoppingGlyph = glyph('Shopping', <>
  <path {...wash} d="M5 8h14l1 9a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Z" />
  <path d="M9 10V6a3 3 0 0 1 6 0v4" />
</>);
export const DoneGlyph = glyph('Completed', <>
  <circle {...wash} cx="12" cy="12" r="9" />
  <path d="m7.5 12 3 3 6-6" />
</>);
