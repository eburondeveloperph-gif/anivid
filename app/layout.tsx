import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Motion Canvas Movie Studio',
  description:
    'Code-first local video production studio that turns episode YAML scripts into timed animations, karaoke captions, SFX mixes, and ready-to-upload exports.',
  openGraph: {
    title: 'Motion Canvas Movie Studio',
    description:
      'Code-first local video production studio that turns episode YAML scripts into timed animations, karaoke captions, SFX mixes, and ready-to-upload exports.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Motion Canvas Movie Studio',
    description:
      'Code-first local video production studio that turns episode YAML scripts into timed animations, karaoke captions, SFX mixes, and ready-to-upload exports.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} dark`}
    >
      <body
        className="font-sans bg-[#0B0D11] text-[#E6E9EF] antialiased selection:bg-[#F59E0B]/30 selection:text-[#FEF3C7]"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
