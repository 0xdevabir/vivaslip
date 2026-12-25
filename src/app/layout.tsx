import type { Metadata, Viewport } from "next";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "@fontsource-variable/literata";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "VivaSlip", template: "%s | VivaSlip" },
  description: "Students answer a few spoken questions about their own written work. You listen and mark when it suits you.",
};

export const viewport: Viewport = { themeColor: "#1d4c7a", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="btn sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50">
          Skip to the content
        </a>
        {children}
      </body>
    </html>
  );
}
