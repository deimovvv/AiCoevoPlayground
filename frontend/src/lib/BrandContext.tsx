import { createContext, useContext, useState, useEffect, useCallback } from "react";
import type { ReactNode } from "react";
import type { Brand } from "./api";
import { fetchBrands } from "./api";

interface BrandContextValue {
  brands: Brand[];
  activeBrand: Brand | null;
  setActiveBrandId: (id: string) => void;
  loading: boolean;
  refreshBrands: () => Promise<void>;
}

const BrandContext = createContext<BrandContextValue | null>(null);

const STORAGE_KEY = "coevo-active-brand-id";

let linkedBrand: string | null = new URLSearchParams(window.location.search).get("marca")?.replace(/[^\w-]+$/, "") || null;

export function BrandProvider({ children }: { children: ReactNode }) {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [activeBrandId, setActiveBrandId] = useState<string | null>(
    () => localStorage.getItem(STORAGE_KEY)
  );
  const [loading, setLoading] = useState(true);

  const loadBrands = useCallback(async () => {
    try {
      const data = await fetchBrands();
      setBrands(data);

      // La marca del link con el que se abrió Studio (`?marca=coevo`) gana, una sola vez y en cualquier pantalla.
      const linked = linkedBrand && data.some((b) => b.id === linkedBrand) ? linkedBrand : null;
      linkedBrand = null;
      if (linked) {
        setActiveBrandId(linked);
        localStorage.setItem(STORAGE_KEY, linked);
      } else if (data.length > 0) {
        // If stored brand no longer exists, fallback to first
        const stored = localStorage.getItem(STORAGE_KEY);
        const exists = data.some((b) => b.id === stored);
        if (!exists) {
          const fallbackId = (data.find((b) => !b.isSandbox) ?? data[0]).id;
          setActiveBrandId(fallbackId);
          localStorage.setItem(STORAGE_KEY, fallbackId);
        }
      }
    } catch (err) {
      console.error("Failed to load brands:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBrands();
  }, [loadBrands]);

  // Estable: varias pantallas la usan en un efecto, y si cambia en cada render vuelven a pedir sus datos.
  const handleSetActiveBrand = useCallback((id: string) => {
    setActiveBrandId(id);
    localStorage.setItem(STORAGE_KEY, id);
  }, []);

  const activeBrand = brands.find((b) => b.id === activeBrandId) ?? null;

  return (
    <BrandContext.Provider
      value={{
        brands,
        activeBrand,
        setActiveBrandId: handleSetActiveBrand,
        loading,
        refreshBrands: loadBrands,
      }}
    >
      {children}
    </BrandContext.Provider>
  );
}

export function useBrand() {
  const ctx = useContext(BrandContext);
  if (!ctx) throw new Error("useBrand must be used within BrandProvider");
  return ctx;
}
