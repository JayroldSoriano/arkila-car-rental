import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Garahe — booking pages for car rental owners',
  description: 'Share one link on Facebook, Instagram and TikTok. Renters see open dates, view cars in 360°, and book. No double bookings across Messenger and web.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#101418' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
