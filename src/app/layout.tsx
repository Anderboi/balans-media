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
import { themeScript } from "@/lib/theme";
import "./globals.css";
import "./planner.css";
import "./ideas.css";

export const metadata: Metadata = {
  title: { default: "21·11 Media", template: "%s · 21·11 Media" },
  description: "Редакционная рабочая область 21·11.",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Theme is applied before hydration. Browser extensions can also modify body.
  return (
    <html lang="ru" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
