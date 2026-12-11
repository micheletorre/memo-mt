import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { isDatabaseConfigured, searchMemories } from "@/lib/db";
import MemoryConsole from "@/components/MemoryConsole";

interface HomeSearchParams {
  share_title?: string;
  share_text?: string;
  share_url?: string;
}

async function AuthenticatedConsole({
  searchParams,
}: {
  searchParams: Promise<HomeSearchParams>;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const params = await searchParams;
  const sharedParts = [
    params.share_title?.trim(),
    params.share_text?.trim(),
    params.share_url?.trim(),
  ].filter(Boolean);
  const initialSharedText = sharedParts.join(" — ");

  const dbConfigured = isDatabaseConfigured();
  let initialData = {
    memories: [] as Awaited<ReturnType<typeof searchMemories>>["memories"],
    locations: [] as string[],
    totalCount: 0,
    upcomingCount: 0,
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
      initialUpcomingCount={initialData.upcomingCount}
      initialSharedText={initialSharedText}
      dbConfigured={dbConfigured}
    />
  );
}

function ConsoleSkeleton() {
  return (
    <div className="min-h-screen bg-[#F4F1EA] px-4 pt-12">
      <div className="mx-auto max-w-4xl animate-pulse space-y-6">
        <div className="h-10 w-44 rounded-xl bg-black/5" />
        <div className="h-28 w-full rounded-3xl bg-black/5" />
        <div className="space-y-4">
          <div className="h-24 w-full rounded-2xl bg-black/5" />
          <div className="h-24 w-full rounded-2xl bg-black/5" />
        </div>
      </div>
    </div>
  );
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<HomeSearchParams>;
}) {
  return (
    <Suspense fallback={<ConsoleSkeleton />}>
      <AuthenticatedConsole searchParams={searchParams} />
    </Suspense>
  );
}
