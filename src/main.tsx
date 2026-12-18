import '@vly-ai/integrations';
import { Toaster } from "@/components/ui/sonner";
import { VlyToolbar } from "../vly-toolbar-readonly.tsx";
import React, { StrictMode, useEffect, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import "./index.css";
import { initTheme } from "@/lib/finance/theme";
import { UpdateChecker } from "./components/UpdateChecker";

// Temayı sayfa yüklenmeden önce uygula (flash önlemek için)
initTheme();

// Lazy load route components for better code splitting
const Landing = lazy(() => import("./pages/Landing.tsx"));
const Dashboard = lazy(() => import("./pages/Dashboard.tsx"));
const Odemeler = lazy(() => import("./pages/Odemeler.tsx"));
const OdemeGecmisi = lazy(() => import("./pages/OdemeGecmisi.tsx"));
const Rapor = lazy(() => import("./pages/Rapor.tsx"));
const Hesaplayicilar = lazy(() => import("./pages/Hesaplayicilar.tsx"));
const Gorevler = lazy(() => import("./pages/Gorevler.tsx"));
const Belgeler = lazy(() => import("./pages/Belgeler.tsx"));
const Ayarlar = lazy(() => import("./pages/Ayarlar.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));

// Simple loading fallback for route transitions
function RouteLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-pulse text-muted-foreground">Loading...</div>
    </div>
  );
}

/** Silent error boundary — if VlyToolbar crashes it renders nothing instead of
 *  crashing the whole app (e.g. hook errors in WebContainer environment). */
class ToolbarErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err: Error) {
    console.warn("[VlyToolbar] Caught error, toolbar disabled:", err.message);
  }
  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

/** Hard guard so runtime errors never leave the preview as a blank page. */
class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string; stack: string }
> {
  state = { hasError: false, message: "", stack: "" };
  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error.message || "Unknown runtime error",
      stack: error.stack || "",
    };
  }
  componentDidCatch(err: Error) {
    console.error("[WebContainer preview] Root crash:", err);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-6">
          <div className="max-w-lg text-center">
            <p className="text-sm font-semibold">Preview runtime error</p>
            <p className="mt-2 text-xs text-muted-foreground break-words">
              {this.state.message}
            </p>
            {this.state.stack && (
              <pre className="mt-3 text-left text-[10px] leading-4 text-muted-foreground/80 max-h-40 overflow-auto rounded border border-border/60 p-2">
                {this.state.stack}
              </pre>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function RouteSyncer() {
  const location = useLocation();
  const navigate = useNavigate();

  // Bildirime tıklanınca ilgili sayfayı aç (web ve masaüstü).
  useEffect(() => {
    const handleNavigate = (event: Event) => {
      const route = (event as CustomEvent<unknown>).detail;
      if (typeof route === "string" && route.startsWith("/")) navigate(route);
    };
    window.addEventListener("mizan:navigate", handleNavigate);
    const bridge = (
      window as unknown as { mizanBridge?: { onNavigate?: (cb: (r: string) => void) => void } }
    ).mizanBridge;
    bridge?.onNavigate?.((route) => {
      window.dispatchEvent(new CustomEvent("mizan:navigate", { detail: route }));
    });
    return () => window.removeEventListener("mizan:navigate", handleNavigate);
  }, [navigate]);
  useEffect(() => {
    window.parent.postMessage(
      { type: "iframe-route-change", path: location.pathname },
      "*",
    );
  }, [location.pathname]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.data?.type === "navigate") {
        if (event.data.direction === "back") window.history.back();
        if (event.data.direction === "forward") window.history.forward();
      }
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  return null;
}


createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RootErrorBoundary>
      <ToolbarErrorBoundary>
        <VlyToolbar />
      </ToolbarErrorBoundary>
      <UpdateChecker />
      <BrowserRouter>
        <RouteSyncer />
        <Suspense fallback={<RouteLoading />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/odemeler" element={<Odemeler />} />
            <Route path="/odeme-gecmisi" element={<OdemeGecmisi />} />
            <Route path="/rapor" element={<Rapor />} />
            <Route path="/gorevler" element={<Gorevler />} />
            <Route path="/hesaplayicilar" element={<Hesaplayicilar />} />
            <Route path="/belgeler" element={<Belgeler />} />
            <Route path="/ayarlar" element={<Ayarlar />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster />
    </RootErrorBoundary>
  </StrictMode>,
);
