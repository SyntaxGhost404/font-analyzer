import type { Metadata, Viewport } from 'next';
import { Fragment_Mono, Schibsted_Grotesk } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import { AppShell } from '@/components/shell/AppShell';
import './globals.css';

const ui = Schibsted_Grotesk({ subsets: ['latin', 'latin-ext'], variable: '--font-ui', display: 'swap' });
const code = Fragment_Mono({ weight: '400', subsets: ['latin', 'latin-ext'], variable: '--font-code', display: 'swap' });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://analyze-any-font.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'Analyze Any Font',
    template: '%s · Analyze Any Font',
  },
  description: 'See which fonts a website uses, preview them, and find free alternatives on Google Fonts.',
  applicationName: 'Analyze Any Font',
  appleWebApp: { capable: true, title: 'Fonts', statusBarStyle: 'default' },
  formatDetection: { telephone: false, email: false, address: false },
  openGraph: {
    type: 'website',
    title: 'Analyze Any Font',
    description: 'See which fonts a website uses, preview them, and find free alternatives.',
    siteName: 'Analyze Any Font',
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f7f7' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

// Applies a saved light or dark choice before the first paint, so there is no flash.
const themeScript = `(function(){try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t;var c=t==='light'?'#f7f7f7':'#0a0a0a';document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.dataset.original=m.content;m.content=c})}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${code.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
        {/* Vercel serves the analytics script, so it only loads on Vercel deployments. */}
        {process.env.VERCEL ? <Analytics /> : null}
      </body>
    </html>
  );
}
