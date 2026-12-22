import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";
import "./styles/style.css";
import "./styles/studio.css";
import "./styles/run.css";
import "./styles/admin.css";
import "./styles/compare.css";

export const metadata: Metadata = {
  title: "Studio",
  description: "Turn a Drive folder into a draft and a Premiere package.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The sign-in box otherwise shows Clerk's "Development mode" notice. This only hides the notice.
    <ClerkProvider
      appearance={{
        options: { unsafe_disableDevelopmentModeWarnings: true },
        variables: { colorPrimary: "#14161a", borderRadius: "14px", fontFamily: "Geist, -apple-system, sans-serif" },
      }}
      localization={{
        signIn: {
          start: {
            title: "Sign in to Tito Studio",
            subtitle: "Enter your email and we will send you a sign-in code. If it does not arrive, check your spam folder.",
          },
        },
      }}
    >
      <html lang="en">
        <head>
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
          <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap" />
        </head>
        <body>{children}</body>
      </html>
    </ClerkProvider>
  );
}
