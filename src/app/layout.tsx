import type { Metadata } from "next";
import { Figtree, Noto_Serif_TC } from "next/font/google";
import "./globals.css";

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-figtree",
  display: "swap",
});

const notoSerifTc = Noto_Serif_TC({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-noto-serif-tc",
  display: "swap",
});

export const metadata: Metadata = {
  title: "IDEF0 Studio｜系統分析與功能解構",
  description:
    "以 A-0 黑箱與 A0 分解繪製 IDEF0 圖，檢查輸入、控制、輸出、機制的上下層邊界。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant">
      <body
        className={`${figtree.variable} ${notoSerifTc.variable} antialiased`}
        style={
          {
            ["--font-ui" as string]: "var(--font-figtree), 'Noto Sans TC', sans-serif",
            ["--font-display" as string]:
              "var(--font-noto-serif-tc), 'Songti TC', serif",
          } as React.CSSProperties
        }
      >
        {children}
      </body>
    </html>
  );
}
