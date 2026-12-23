"use client"

import type React from "react"

import { useState } from "react"
import { useAuth } from "@/lib/auth-context"
import { useTheme } from "@/lib/theme-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { User, LogOut, Cloud, CheckCircle2, Mail, Eye, EyeOff, Sun, Moon, EyeIcon, UserCircle2 } from "lucide-react"

type View = "main" | "signin" | "signup" | "forgot-password"

export function UnifiedSettings() {
  const { user, isGuest, signIn, signUp, signOut } = useAuth()
  const { theme, setTheme } = useTheme()
  const [view, setView] = useState<View>("main")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState("")

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setLoading(true)

    const { error } = await signIn(email, password)

    if (error) {
      setError(error.message)
    } else {
      setView("main")
      setEmail("")
      setPassword("")
      setShowPassword(false)
    }

    setLoading(false)
  }

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setMessage("")
    setLoading(true)

    const { error } = await signUp(email, password, "doctor")

    if (error) {
      setError(error.message)
    } else {
      setMessage("Check your email to confirm your account!")
      setEmail("")
      setPassword("")
      setShowPassword(false)
    }

    setLoading(false)
  }

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setMessage("")
    setLoading(true)

    const { createClient } = await import("@/lib/supabase/client")
    const supabase = createClient()

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    })

    if (error) {
      setError(error.message)
    } else {
      setMessage("Password reset email sent! Check your inbox.")
    }

    setLoading(false)
  }

  const handleSignOut = async () => {
    await signOut()
    setView("main")
  }

  // Sign In View
  if (view === "signin") {
    return (
      <div className="space-y-4">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Sign In</h3>
          <p className="text-xs text-muted-foreground">Access cloud features and sync across devices</p>
        </div>

        <form onSubmit={handleSignIn} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="signin-email" className="text-xs">
              Email
            </Label>
            <Input
              id="signin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="h-8 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signin-password" className="text-xs">
              Password
            </Label>
            <div className="relative">
              <Input
                id="signin-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="h-8 text-xs pr-8"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="absolute right-0 top-0 h-8 w-8 p-0 hover:bg-transparent"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? (
                  <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                ) : (
                  <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                )}
              </Button>
            </div>
          </div>

          {error && <div className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">{error}</div>}

          <div className="flex gap-2">
            <Button type="submit" disabled={loading} className="flex-1 h-8 text-xs">
              {loading ? "Signing in..." : "Sign In"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setView("main")
                setError("")
                setEmail("")
                setPassword("")
                setShowPassword(false)
              }}
              className="h-8 text-xs"
            >
              Cancel
            </Button>
          </div>

          <div className="flex flex-col gap-1">
            <Button
              type="button"
              variant="link"
              onClick={() => {
                setView("forgot-password")
                setError("")
                setPassword("")
                setShowPassword(false)
              }}
              className="h-auto p-0 text-xs text-muted-foreground"
            >
              Forgot password?
            </Button>
            <Button
              type="button"
              variant="link"
              onClick={() => {
                setView("signup")
                setError("")
                setEmail("")
                setPassword("")
                setShowPassword(false)
              }}
              className="h-auto p-0 text-xs text-muted-foreground"
            >
              Don't have an account? Sign up
            </Button>
          </div>
        </form>
      </div>
    )
  }

  // Sign Up View
  if (view === "signup") {
    return (
      <div className="space-y-4">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Create Account</h3>
          <p className="text-xs text-muted-foreground">Unlock cloud sync, collaboration, and more</p>
        </div>

        <form onSubmit={handleSignUp} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="signup-email" className="text-xs">
              Email
            </Label>
            <Input
              id="signup-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="h-8 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signup-password" className="text-xs">
              Password
            </Label>
            <div className="relative">
              <Input
                id="signup-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                className="h-8 text-xs pr-8"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="absolute right-0 top-0 h-8 w-8 p-0 hover:bg-transparent"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? (
                  <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                ) : (
                  <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                )}
              </Button>
            </div>
          </div>

          {error && <div className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">{error}</div>}

          {message && (
            <div className="rounded-md bg-green-500/10 p-2 text-xs text-green-600 dark:text-green-400 flex items-start gap-2">
              <Mail className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
              <span>{message}</span>
            </div>
          )}

          <div className="flex gap-2">
            <Button type="submit" disabled={loading} className="flex-1 h-8 text-xs">
              {loading ? "Creating account..." : "Sign Up"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setView("main")
                setError("")
                setMessage("")
                setEmail("")
                setPassword("")
                setShowPassword(false)
              }}
              className="h-8 text-xs"
            >
              Cancel
            </Button>
          </div>

          <div className="flex justify-center">
            <Button
              type="button"
              variant="link"
              onClick={() => {
                setView("signin")
                setError("")
                setMessage("")
                setEmail("")
                setPassword("")
                setShowPassword(false)
              }}
              className="h-auto p-0 text-xs text-muted-foreground"
            >
              Already have an account? Sign in
            </Button>
          </div>
        </form>
      </div>
    )
  }

  // Forgot Password View
  if (view === "forgot-password") {
    return (
      <div className="space-y-4">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Reset Password</h3>
          <p className="text-xs text-muted-foreground">Enter your email to receive a password reset link</p>
        </div>

        <form onSubmit={handleForgotPassword} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="forgot-email" className="text-xs">
              Email
            </Label>
            <Input
              id="forgot-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="h-8 text-xs"
            />
          </div>

          {error && <div className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">{error}</div>}

          {message && (
            <div className="rounded-md bg-green-500/10 p-2 text-xs text-green-600 dark:text-green-400 flex items-start gap-2">
              <Mail className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
              <span>{message}</span>
            </div>
          )}

          <div className="flex gap-2">
            <Button type="submit" disabled={loading} className="flex-1 h-8 text-xs">
              {loading ? "Sending..." : "Send Reset Link"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setView("signin")
                setError("")
                setMessage("")
                setEmail("")
              }}
              className="h-8 text-xs"
            >
              Back
            </Button>
          </div>
        </form>
      </div>
    )
  }

  // Main Settings View
  return (
    <div className="space-y-4">
      {/* Account Section */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Account</h3>
        {isGuest ? (
          <div className="flex items-center gap-3 rounded-lg border p-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
              <User className="h-5 w-5 text-muted-foreground" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium">Guest Mode</p>
              <p className="text-xs text-muted-foreground truncate">Local First Encrypted Storage</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-lg border p-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary">
              <UserCircle2 className="h-5 w-5 text-primary-foreground" fill="currentColor" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium truncate">{user?.email}</p>
              <p className="text-xs text-muted-foreground">Signed in</p>
            </div>
          </div>
        )}
      </div>

      {/* Theme Section */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Appearance</h3>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            className={`flex-1 h-9 transition-colors ${
              theme === "light"
                ? "bg-accent border-foreground/20"
                : "bg-transparent hover:bg-accent hover:border-foreground/20"
            }`}
            onClick={() => setTheme("light")}
          >
            <Sun
              className={`h-3.5 w-3.5 mr-2 ${theme === "light" ? "" : ""}`}
              fill={theme === "light" ? "currentColor" : "none"}
            />
            <span className="text-xs">Light</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className={`flex-1 h-9 transition-colors ${
              theme === "dark"
                ? "bg-accent border-foreground/20"
                : "bg-transparent hover:bg-accent hover:border-foreground/20"
            }`}
            onClick={() => setTheme("dark")}
          >
            <Moon
              className={`h-3.5 w-3.5 mr-2 ${theme === "dark" ? "" : ""}`}
              fill={theme === "dark" ? "currentColor" : "none"}
            />
            <span className="text-xs">Dark</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className={`flex-1 h-9 transition-colors ${
              theme === "eye-friendly"
                ? "bg-accent border-foreground/20"
                : "bg-transparent hover:bg-accent hover:border-foreground/20"
            }`}
            onClick={() => setTheme("eye-friendly")}
          >
            <EyeIcon className="h-3.5 w-3.5 mr-2" />
            <span className="text-xs">Sepia</span>
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Cloud</h3>
        <p>*** these are features for later ***</p>
        {isGuest ? (
          <>
            <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
              <p className="text-xs font-medium">Unlock Cloud Features:</p>
              <ul className="space-y-1 text-xs text-muted-foreground">
                <li className="flex items-start gap-2">
                  <Cloud className="h-3 w-3 mt-0.5 flex-shrink-0" />
                  <span>Sync across devices</span>
                </li>
                <li className="flex items-start gap-2">
                  <Cloud className="h-3 w-3 mt-0.5 flex-shrink-0" />
                  <span>Share with colleagues</span>
                </li>
                <li className="flex items-start gap-2">
                  <Cloud className="h-3 w-3 mt-0.5 flex-shrink-0" />
                  <span>Cloud backup</span>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-2">
              <Button onClick={() => setView("signup")} size="sm" className="w-full h-8 text-xs">
                Create Account
              </Button>
              <Button onClick={() => setView("signin")} variant="outline" size="sm" className="w-full h-8 text-xs">
                Sign In
              </Button>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2 rounded-lg border bg-green-500/10 p-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-green-600 dark:text-green-400 flex-shrink-0" />
                <p className="text-xs font-medium text-green-600 dark:text-green-400">Cloud features enabled</p>
              </div>
            </div>

            <Button onClick={handleSignOut} variant="outline" size="sm" className="w-full h-8 text-xs bg-transparent">
              <LogOut className="mr-2 h-3 w-3" />
              Sign Out
            </Button>
          </div>
        )}
      </div>

      <Separator />

    </div>
  )
}
