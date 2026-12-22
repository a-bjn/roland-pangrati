import type { Metadata, Viewport } from "next";
import { Shippori_Mincho, Zen_Kaku_Gothic_New } from "next/font/google";
import "./globals.css";

const display = Shippori_Mincho({
  variable: "--font-mincho",
  weight: "400",
  subsets: ["latin", "latin-ext"],
});
const text = Zen_Kaku_Gothic_New({
  variable: "--font-gothic",
  weight: "400",
  subsets: ["latin", "latin-ext"],
});

const description =
  "Paintings and folding screens by Roland Pangrati: pigment, gold, silver and copper on paper. Watch them being painted.";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.rolandpangrati.com"),
  title: "Roland Pangrati, painter",
  description,
  openGraph: {
    title: "Roland Pangrati, painter",
    description,
    images: [{ url: "/art/found.webp", width: 1791, height: 1200 }],
  },
};

export const viewport: Viewport = { themeColor: "#0a0a0a" };

// Decided before the first paint, so the page never flashes from one layout to the other.
const chooseLayout = `matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.add("tour")`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: chooseLayout }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
