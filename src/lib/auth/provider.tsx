import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Loader2 } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { startAdminData, stopAdminData } from "@/lib/store";
import { AdminLogin } from "@/components/admin-login";
import { Button } from "@/components/ui/button";

interface AuthContextType {
  user: User | null;
  role: string | null;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  role: null,
  logout: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authStatus, setAuthStatus] = useState<
    "loading" | "authenticated" | "unauthenticated" | "unreachable"
  >("loading");
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [adminRole, setAdminRole] = useState<string | null>(null);
  const [initialError, setInitialError] = useState<string | null>(null);

  const logout = useCallback(async () => {
    try {
      // "local": yalnızca bu tarayıcı çıkar; yöneticinin telefondaki Takasla oturumu kapanmaz
      await supabase.auth.signOut({ scope: "local" });
    } catch (err) {
      console.error("Çıkış hatası:", err);
    } finally {
      stopAdminData();
      setAdminUser(null);
      setAdminRole(null);
      setAuthStatus("unauthenticated");
    }
  }, []);

  // Kullanıcının profiles.role değerini doğrula
  const verifyAdminRole = useCallback(async (user: User): Promise<boolean> => {
    try {
      const { data: profile, error } = await supabase.rpc("get_my_profile");

      // Bağlantı ya da sunucu hatası yetkisizlik değildir: oturumu kapatma, tekrar denet
      if (error) {
        console.error("Admin yetki kontrol hatası:", error);
        setAuthStatus("unreachable");
        return false;
      }

      if (!profile || profile.role !== "admin") {
        await supabase.auth.signOut({ scope: "local" });
        setAdminUser(null);
        setAdminRole(null);
        setAuthStatus("unauthenticated");
        setInitialError("Bu hesabın yönetici yetkisi bulunmuyor.");
        return false;
      }

      setAdminUser(user);
      setAdminRole(profile.role);
      setAuthStatus("authenticated");
      setInitialError(null);
      startAdminData();
      return true;
    } catch (err) {
      console.error("Admin yetki kontrol hatası:", err);
      setAuthStatus("unreachable");
      return false;
    }
  }, []);

  // Sayfa ilk yüklendiğinde veya yenilendiğinde session kontrolü
  useEffect(() => {
    let isMounted = true;

    async function initSession() {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError || !session?.user) {
          if (isMounted) {
            setAuthStatus("unauthenticated");
          }
          return;
        }

        // Mevcut session var, admin rolünü zorunlu olarak doğrula
        await verifyAdminRole(session.user);
      } catch (err) {
        console.error("Oturum başlatma hatası:", err);
        if (isMounted) {
          setAuthStatus("unauthenticated");
        }
      }
    }

    initSession();

    // Supabase auth durum değişikliklerini dinle
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!isMounted) return;

      if (event === "SIGNED_OUT" || !session) {
        stopAdminData();
        setAdminUser(null);
        setAdminRole(null);
        setAuthStatus("unauthenticated");
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [verifyAdminRole]);

  // Login ekranından başarılı giriş yapıldığında tetiklenir
  const handleLoginSuccess = (user: User, role: string) => {
    setAdminUser(user);
    setAdminRole(role);
    setAuthStatus("authenticated");
    setInitialError(null);
    startAdminData();
  };

  // 1. Session ve Rol Kontrol Ediliyor (Yükleme Ekranı)
  if (authStatus === "loading") {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-bg p-4 text-center">
        <div className="flex flex-col items-center gap-4">
          <div className="flex items-center justify-center size-16 rounded-2xl bg-shell ring-1 ring-line/60 shadow-lg animate-pulse">
            <img
              src="/logo-takasla.png"
              alt="Takasla"
              className="h-9 w-auto object-contain"
            />
          </div>
          <div className="flex items-center gap-2.5 text-accent text-sm font-medium">
            <Loader2 className="size-4 animate-spin text-accent" />
            <span>Yönetici oturumu doğrulanıyor...</span>
          </div>
        </div>
      </div>
    );
  }

  if (authStatus === "unreachable") {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg p-4">
        <div role="alert" className="w-full max-w-sm rounded-2xl bg-card p-6 text-center">
          <h1 className="text-base font-semibold text-ink">Sunucuya ulaşılamadı</h1>
          <p className="mt-1 text-sm text-muted">
            Oturumun açık kaldı. İnternet bağlantını kontrol edip tekrar dene.
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <Button variant="primary" size="md" onClick={() => window.location.reload()}>
              Tekrar dene
            </Button>
            <Button variant="secondary" size="md" onClick={logout}>
              Çıkış yap
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Oturum Yok veya Rol Admin Değil (Login Ekranı)
  if (authStatus === "unauthenticated") {
    return (
      <AdminLogin
        initialError={initialError}
        onSuccess={handleLoginSuccess}
      />
    );
  }

  // 3. Doğrulanmış Yönetici Oturumu (Dashboard)
  return (
    <AuthContext.Provider value={{ user: adminUser, role: adminRole, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
