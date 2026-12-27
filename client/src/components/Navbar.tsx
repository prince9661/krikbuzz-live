import { Link } from "react-router-dom";
import { Moon, Sun, Radio, WifiOff, RefreshCw, LogOut, User } from "lucide-react";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import type { ConnectionStatus } from "../hooks/useMatchStream";

interface NavbarProps {
  connectionStatus?: ConnectionStatus;
  viewers?: number;
}

export function Navbar({ connectionStatus, viewers }: NavbarProps) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur">
      <div className="max-w-5xl mx-auto px-3 sm:px-4 h-14 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            to="/"
            className="flex items-center gap-2 font-extrabold tracking-tight text-base sm:text-lg text-emerald-700 dark:text-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white text-xs font-black">
              KB
            </span>
            <span className="truncate">Krikbuzz Live</span>
          </Link>

          {connectionStatus && (
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                connectionStatus === "live"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  : connectionStatus === "reconnecting"
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
              }`}
            >
              {connectionStatus === "live" && (
                <>
                  <Radio className="w-3 h-3 animate-pulse" aria-hidden="true" />
                  <span>Live</span>
                </>
              )}
              {connectionStatus === "reconnecting" && (
                <>
                  <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
                  <span>Reconnecting</span>
                </>
              )}
              {connectionStatus === "offline" && (
                <>
                  <WifiOff className="w-3 h-3" aria-hidden="true" />
                  <span>Offline</span>
                </>
              )}
            </span>
          )}

          {typeof viewers === "number" && (
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {viewers} watching
            </span>
          )}
        </div>

        <nav className="flex items-center gap-2" aria-label="Primary navigation">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                <User className="w-3 h-3" aria-hidden="true" />
                {user.name}
                {user.role === "admin" && (
                  <span className="ml-1 text-[10px] uppercase font-bold text-amber-600 dark:text-amber-400">
                    Admin
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={logout}
                aria-label="Log out"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <Link
                to="/login"
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                Login
              </Link>
              <Link
                to="/signup"
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                Sign up
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
