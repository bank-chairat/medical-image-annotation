"use client"

import { useTheme } from "@/lib/theme-context"
import { Button } from "@/components/ui/button"
import { Sun, Moon, Eye } from "lucide-react"

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()

  return (
    <div className="flex items-center gap-0.5">
      <Button
        size="sm"
        variant="ghost"
        className={`h-8 w-8 p-0 transition-colors ${
          theme === "light"
            ? "bg-accent text-foreground"
            : "text-muted-foreground hover:bg-accent hover:text-foreground"
        }`}
        onClick={() => setTheme("light")}
        title="Light mode"
      >
        <Sun className="h-4 w-4" fill={theme === "light" ? "currentColor" : "none"} />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className={`h-8 w-8 p-0 transition-colors ${
          theme === "dark" ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
        }`}
        onClick={() => setTheme("dark")}
        title="Dark mode"
      >
        <Moon className="h-4 w-4" fill={theme === "dark" ? "currentColor" : "none"} />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className={`h-8 w-8 p-0 transition-colors ${
          theme === "eye-friendly"
            ? "bg-accent text-foreground"
            : "text-muted-foreground hover:bg-accent hover:text-foreground"
        }`}
        onClick={() => setTheme("eye-friendly")}
        title="Eye-friendly mode"
      >
        <Eye className="h-4 w-4" />
      </Button>
    </div>
  )
}
