"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

type ThemeMode = "light" | "dark";

interface ThemeContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  toggleTheme: () => {},
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("light");

  const applyThemeClass = useCallback((mode: ThemeMode) => {
    const root = document.documentElement;
    root.classList.toggle("dark", mode === "dark");
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem("pulse_theme_mode");
    const initial: ThemeMode = saved === "dark" ? "dark" : "light";
    setThemeState(initial);
    applyThemeClass(initial);
  }, [applyThemeClass]);

  const setTheme = useCallback(
    (mode: ThemeMode) => {
      setThemeState(mode);
      window.localStorage.setItem("pulse_theme_mode", mode);
      applyThemeClass(mode);
    },
    [applyThemeClass]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [setTheme, theme]);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function usePulseTheme() {
  return useContext(ThemeContext);
}
