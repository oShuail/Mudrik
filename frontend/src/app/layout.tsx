import './globals.css';
import './platform.css';
import './stage.css';
import type {ReactNode} from 'react';
import {IBM_Plex_Sans_Arabic, Noto_Sans_Arabic, Readex_Pro} from 'next/font/google';

// next/font downloads the fonts at build time and serves them from our own origin, so the running app
// makes no request to Google.
// 3.2: Arabic font of the client's prototype (renderer), exposed as --font-arabic.
const arabic = Noto_Sans_Arabic({subsets: ['arabic'], weight: ['400', '600', '700'], display: 'swap', variable: '--font-arabic'});
// Platform identity font (Mudrik's own pages only), exposed as --font-platform. See platform.css.
const platform = IBM_Plex_Sans_Arabic({subsets: ['arabic', 'latin'], weight: ['400', '500', '600', '700'], display: 'swap', variable: '--font-platform'});
// Headings on Mudrik's own pages ("Linen and navy" look), exposed as --font-heading. See platform.css.
const heading = Readex_Pro({subsets: ['arabic', 'latin'], weight: ['500', '600', '700'], display: 'swap', variable: '--font-heading'});

export default function Layout({children}: {children: ReactNode}) {
  return <html lang="ar" dir="rtl" className={`${arabic.variable} ${platform.variable} ${heading.variable}`}><body>{children}</body></html>;
}
