import { clerkMiddleware } from "@clerk/nextjs/server";

// Next.js 16 renamed middleware.ts to proxy.ts. clerkMiddleware() only makes the Clerk
// session available to auth() on the server; it does NOT decide who may see what.
//
// Authorization lives next to the data, as Clerk now recommends (path matching in a proxy
// can drift from how Next routes requests):
//   - (app)/layout.tsx: signed-out -> /sign-in, no active profile -> "Nu ai acces"
//   - every server action: requireProfile()
//   - Postgres RLS on every query made with the user client
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

export default clerkMiddleware({
  contentSecurityPolicy: {
    strict: true,
    directives: {
      "connect-src": supabaseUrl ? [supabaseUrl, "https://*.supabase.co"] : ["https://*.supabase.co"],
      "img-src": supabaseUrl ? [supabaseUrl, "https://*.supabase.co", "blob:", "data:"] : ["https://*.supabase.co", "blob:", "data:"],
      "worker-src": ["self", "blob:"],
      "object-src": ["none"],
      "base-uri": ["self"],
      "frame-ancestors": ["none"],
    },
  },
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
