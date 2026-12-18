import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";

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
      appearance={{ options: { unsafe_disableDevelopmentModeWarnings: true } }}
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
        <body>{children}</body>
      </html>
    </ClerkProvider>
  );
}
