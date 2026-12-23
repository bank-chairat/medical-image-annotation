"use client"

import type React from "react"

import { useState } from "react"
import { useAuth } from "@/lib/auth-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { User, LogOut, Cloud, CheckCircle2, Mail } from "lucide-react"

export function AuthProfile() {
  const { user, isGuest, signIn, signUp, signOut, syncLocalToCloud } = useAuth()
  const [view, setView] = useState<"profile" | "signin" | "signup">("profile")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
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
      setView("profile")
      setEmail("")
      setPassword("")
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
    }

    setLoading(false)
  }

  const handleSignOut = async () => {
    await signOut()
    setView("profile")
  }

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
            <Input
              id="signin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="h-8 text-xs"
            />
          </div>

          {error && <div className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">{error}</div>}

          <div className="flex gap-2">
            <Button type="submit" disabled={loading} className="flex-1 h-8 text-xs">
              {loading ? "Signing in..." : "Sign In"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setView("profile")} className="h-8 text-xs">
              Cancel
            </Button>
          </div>

          <Button
            type="button"
            variant="link"
            onClick={() => setView("signup")}
            className="h-auto p-0 text-xs text-muted-foreground"
          >
            Don't have an account? Sign up
          </Button>
        </form>
      </div>
    )
  }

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
            <Input
              id="signup-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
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
              {loading ? "Creating account..." : "Sign Up"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setView("profile")} className="h-8 text-xs">
              Cancel
            </Button>
          </div>

          <Button
            type="button"
            variant="link"
            onClick={() => setView("signin")}
            className="h-auto p-0 text-xs text-muted-foreground"
          >
            Already have an account? Sign in
          </Button>
        </form>
      </div>
    )
  }

  // Profile view
  if (isGuest) {
    return (
      <div className="space-y-4">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
            <User className="h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h3 className="text-sm font-semibold">Guest Mode</h3>
            <p className="text-xs text-muted-foreground">Working offline with local storage</p>
          </div>
        </div>

        <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 text-green-600 dark:text-green-400" />
            <p className="text-xs text-muted-foreground">All data encrypted locally</p>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 text-green-600 dark:text-green-400" />
            <p className="text-xs text-muted-foreground">Works offline</p>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 text-green-600 dark:text-green-400" />
            <p className="text-xs text-muted-foreground">No account required</p>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium">Unlock Cloud Features:</p>
          <ul className="space-y-1 text-xs text-muted-foreground">
            <li className="flex items-start gap-2">
              <Cloud className="h-3 w-3 mt-0.5" />
              <span>Sync across devices</span>
            </li>
            <li className="flex items-start gap-2">
              <Cloud className="h-3 w-3 mt-0.5" />
              <span>Share with colleagues</span>
            </li>
            <li className="flex items-start gap-2">
              <Cloud className="h-3 w-3 mt-0.5" />
              <span>Cloud backup</span>
            </li>
            <li className="flex items-start gap-2">
              <Cloud className="h-3 w-3 mt-0.5" />
              <span>Collaboration tools</span>
            </li>
          </ul>
        </div>

        <div className="flex flex-col gap-2">
          <Button onClick={() => setView("signup")} className="w-full h-8 text-xs">
            Create Account
          </Button>
          <Button onClick={() => setView("signin")} variant="outline" className="w-full h-8 text-xs">
            Sign In
          </Button>
        </div>
      </div>
    )
  }

  // Authenticated user profile
  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center gap-3">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary">
          <User className="h-8 w-8 text-primary-foreground" />
        </div>
        <div className="text-center">
          <h3 className="text-sm font-semibold">{user?.email}</h3>
          <p className="text-xs text-muted-foreground">Authenticated User</p>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border bg-green-500/10 p-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />
          <p className="text-xs font-medium text-green-600 dark:text-green-400">Cloud features enabled</p>
        </div>
      </div>

      <Button onClick={handleSignOut} variant="outline" className="w-full h-8 text-xs bg-transparent">
        <LogOut className="mr-2 h-3 w-3" />
        Sign Out
      </Button>
    </div>
  )
}
