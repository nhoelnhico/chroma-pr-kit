import type { Metadata, Viewport } from 'next'
import { DM_Sans, Playfair_Display } from 'next/font/google'
import './globals.css'

const sans = DM_Sans({ subsets: ['latin'], variable: '--font-sans' })
const serif = Playfair_Display({ subsets: ['latin'], style: ['normal', 'italic'], variable: '--font-serif' })

export const metadata: Metadata = {
  title: 'Track your PR package · GRWM Cosmetics',
  description: 'GRWM Cosmetics by Chromaesthetics Inc.: check where your PR package is.',
}
export const viewport: Viewport = { themeColor: '#b7306b' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  )
}
