import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"

export default async function AppPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/auth/login")
  }

  // Get user profile
  const { data: profile } = await supabase.from("user_profiles").select("*").eq("id", user.id).single()

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-semibold">Medical Imaging Platform</h1>
            <div className="flex items-center gap-4">
              <span className="text-sm text-muted-foreground">{profile?.full_name || user.email}</span>
              <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium">
                {profile?.role || "user"}
              </span>
            </div>
          </div>
        </div>
      </header>
      <main className="flex-1 container mx-auto px-4 py-8">
        <p className="text-muted-foreground">Your authenticated medical imaging application will go here.</p>
      </main>
    </div>
  )
}
