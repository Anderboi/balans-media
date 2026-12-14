import type { Metadata } from "next";
import "@fontsource-variable/onest";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/montserrat";
// Keep the original typefaces available to saved video compositions.
import "@fontsource-variable/golos-text";
import "@fontsource/pt-serif/cyrillic-400.css";
import "@fontsource/pt-serif/latin-400.css";
import "@fontsource/ibm-plex-mono/cyrillic-400.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Balans Media", template: "%s · Balans Media" },
  description: "Редакционная рабочая область Balans.",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Browser extensions (for example ColorZilla adds cz-shortcut-listen) can modify
  // <body> before React hydrates. Suppress only this element's attribute mismatch.
  return <html lang="ru"><body suppressHydrationWarning>{children}</body></html>;
}
