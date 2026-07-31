import type { Metadata } from "next"
import type { CSSProperties, ReactNode } from "react"
import Link from "next/link"
import "./globals.css"
import { getBrand } from "@/lib/brand"
import { CartProvider } from "@/components/CartProvider"
import { CartButton } from "@/components/CartButton"
import { CartDrawer } from "@/components/CartDrawer"

export const metadata: Metadata = {
  title: {
    default: "PromptShop",
    template: "%s | PromptShop",
  },
  description: "One sentence in. A live storefront out.",
}

export default async function RootLayout({
  children,
}: {
  children: ReactNode
}) {
  const brand = await getBrand()

  // Generated brand colors drive the whole theme via CSS variables —
  // components reference var(--brand-primary) / var(--brand-secondary).
  const themeVars = {
    "--brand-primary": brand.primaryColor,
    "--brand-secondary": brand.secondaryColor,
  } as CSSProperties

  return (
    <html lang="en" style={themeVars}>
      <body className="flex min-h-screen flex-col bg-white font-sans text-gray-900 antialiased">
        <CartProvider>
          <header className="sticky top-0 z-40 border-b border-gray-200 bg-white/90 backdrop-blur">
            <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
              <Link
                href="/"
                className="text-lg font-bold tracking-tight text-[var(--brand-primary)]"
              >
                {brand.name}
              </Link>
              <CartButton />
            </div>
          </header>

          <main className="flex-1">{children}</main>

          <footer className="border-t border-gray-200 py-6">
            <div className="mx-auto max-w-6xl px-4 text-center text-xs text-gray-500 sm:px-6">
              {brand.tagline} — powered by Medusa + AI orchestration
            </div>
          </footer>

          <CartDrawer />
        </CartProvider>
      </body>
    </html>
  )
}
