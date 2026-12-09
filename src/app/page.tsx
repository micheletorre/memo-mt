import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { isDatabaseConfigured, searchMemories } from "@/lib/db";
import MemoryConsole from "@/components/MemoryConsole";

async function AuthenticatedConsole() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const dbConfigured = isDatabaseConfigured();
  let initialData = {
    memories: [] as Awaited<ReturnType<typeof searchMemories>>["memories"],
    locations: [] as string[],
    totalCount: 0,
  };

  if (dbConfigured) {
    try {
      initialData = await searchMemories({ limit: 50 });
    } catch (err) {
      console.error("Initial memory load error:", err);
    }
  }

  return (
    <MemoryConsole
      user={session}
      initialMemories={initialData.memories}
      initialLocations={initialData.locations}
      initialTotalCount={initialData.totalCount}
      dbConfigured={dbConfigured}
    />
  );
}

function ConsoleSkeleton() {
  return (
    <div className="min-h-screen bg-[#07080d] px-4 pt-12">
      <div className="mx-auto max-w-4xl animate-pulse space-y-6">
        <div className="h-10 w-44 rounded-xl bg-white/5" />
        <div className="h-28 w-full rounded-3xl bg-white/5" />
        <div className="space-y-4">
          <div className="h-24 w-full rounded-2xl bg-white/5" />
          <div className="h-24 w-full rounded-2xl bg-white/5" />
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<ConsoleSkeleton />}>
      <AuthenticatedConsole />
    </Suspense>
  );
}
