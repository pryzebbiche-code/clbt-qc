import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

const PUBLIC = ['/login', '/auth', '/offline', '/manifest.webmanifest', '/sw.js', '/icons', '/api/cron', '/favicon'];

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const path = request.nextUrl.pathname;
  if (!url || !key) {
    // Configuration absente : page d'erreur explicite, jamais de mode démonstration implicite.
    if (path.startsWith('/configuration-requise')) return NextResponse.next();
    return NextResponse.redirect(new URL('/configuration-requise', request.url));
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user && !PUBLIC.some((p) => path.startsWith(p)) && !path.startsWith('/configuration-requise')) {
    if (path.startsWith('/api/')) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    const to = new URL('/login', request.url);
    if (path !== '/') to.searchParams.set('next', path);
    return NextResponse.redirect(to);
  }
  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|icons/|sw.js|manifest.webmanifest|offline.html).*)'] };
