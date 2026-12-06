import type { Metadata, Viewport } from "next";
import "@fontsource/young-serif/400.css";
import "@fontsource-variable/figtree/index.css";
import "@fontsource/caveat/500.css";
import "@fontsource/caveat/700.css";
import { Footer, TopBar } from "@/components/TopBar";
import { AiConsent } from "@/components/AiConsent";
import { InstallApp } from "@/components/InstallApp";
import "./globals.css";

// Fonts are bundled from npm (@fontsource) so builds never depend on reaching Google Fonts.

export const metadata: Metadata = {
  title: { default: "Oma's Cookbook", template: "%s · Oma's Cookbook" },
  description: "Oma's family recipes: the bakes, the puddings and the Sunday dinners.",
  // iPhone "Add to Home Screen" opens full screen, like the Android install.
  appleWebApp: { capable: true, title: "Oma's Cookbook", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#fffaf2", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IE">
      <body>
        <TopBar />
        <main>{children}</main>
        <Footer />
        <AiConsent />
        <InstallApp />
      </body>
    </html>
  );
}
