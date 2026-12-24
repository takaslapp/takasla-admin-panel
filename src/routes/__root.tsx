import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { useEffect } from "react";
import { Toaster } from "sonner";
import { AuthProvider } from "@/lib/auth/provider";
import { THEME_SCRIPT, useTheme, watchTheme } from "@/lib/theme";
import appCss from "../styles.css?url";

const APP_NAME = "Takasla - Admin Paneli";

function ThemedToaster() {
  return <Toaster richColors theme={useTheme()} position="top-right" />;
}

/** Giriş ekranında da çalışsın diye oturum denetiminin dışında durur */
function ThemeWatcher() {
  useEffect(watchTheme, []);
  return null;
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: APP_NAME },
      { name: "theme-color", content: "#255a47" },
      {
        name: "description",
        content: "Takasla — Parayla değil takasla. Mobil uygulama yönetim paneli.",
      },
      { name: "robots", content: "noindex, nofollow, noarchive, nosnippet" },
      { name: "googlebot", content: "noindex, nofollow, noarchive, nosnippet" },
    ],
    links: [
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32.png" },
      { rel: "stylesheet", href: appCss },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  component: () => (
    <html lang="tr" className="antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        <AuthProvider>
          <Outlet />
          <ThemedToaster />
        </AuthProvider>
        <ThemeWatcher />
        <Scripts />
      </body>
    </html>
  ),
});
