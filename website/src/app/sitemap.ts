import type { MetadataRoute } from 'next';

import { answersUpdated } from '@/content/answers';
import { posts } from '@/content/blog';
import { competitors, compareSlug } from '@/content/competitors';
import { useCases } from '@/content/use-cases';
import { routeLocales } from '@/lib/route-locales';
import { absoluteUrl, hreflangLanguages } from '@/lib/site';

// `/delete-account` is listed on purpose. Google Play requires the deletion URL
// to be publicly reachable and findable, and a page reachable only by someone
// who already has the link is neither.
// `/mcp` is listed for the same reason as the line above it, minus the
// obligation: somebody whose assistant refuses to connect goes looking for the
// page, and a help page nobody can find is a support email instead.
// Copy on the English landing, compare, alternatives and use-case pages was last revised for the US-first site.
const landingUpdated = new Date('2026-12-11');
const isSeoLanding = (p: string) =>
  p.startsWith('/compare') ||
  p === '/best-bill-splitting-apps' ||
  p.startsWith('/alternatives') ||
  p.startsWith('/use-cases') ||
  p === '/answers';
const blogDate = (p: string) => posts.find((x) => p === `/blog/${x.slug}`)?.date;

const paths = [
  '',
  '/privacy',
  '/security',
  '/terms',
  '/refund',
  '/support',
  '/delete-account',
  '/mcp',
  '/business',
  '/personal',
  '/family',
  '/compare',
  ...competitors.map((c) => `/compare/${compareSlug(c)}`),
  '/alternatives/splitwise-alternative',
  '/best-bill-splitting-apps',
  '/open-source',
  '/invite',
  '/pricing',
  '/calculators',
  '/split-bill-calculator',
  '/rent-split-calculator',
  '/trip-expense-calculator',
  '/restaurant-bill-calculator',
  '/press',
  '/answers',
  ...useCases.map((u) => `/use-cases/${u.slug}`),
  '/blog',
  ...posts.map((p) => `/blog/${p.slug}`),
];

// lastModified is set only where a real date exists: the compare pages carry the
// date their competitor facts were checked, posts their date, /answers the date
// its answers were last checked against the app. A blanket `new Date()` would claim
// every page changed on every build.
// English-only routes are listed once with no hreflang alternates.
export default function sitemap(): MetadataRoute.Sitemap {
  return paths.flatMap((path) => {
    const pathLocales = routeLocales(path);
    return pathLocales.map((locale) => ({
      url: absoluteUrl(`/${locale}${path}`),
      changeFrequency: path === '' ? ('weekly' as const) : ('monthly' as const),
      priority:
        path === ''
          ? 1
          : isSeoLanding(path)
            ? 0.8
            : ['/personal', '/business'].includes(path)
              ? 0.7
              : 0.4,
      ...(blogDate(path) ? { lastModified: new Date(blogDate(path)!) } : {}),
      ...(path === '/answers' ? { lastModified: new Date(answersUpdated) } : {}),
      ...(path.startsWith('/compare/') || path.startsWith('/alternatives')
        ? { lastModified: landingUpdated }
        : path === '/compare' || path.startsWith('/use-cases')
          ? { lastModified: landingUpdated }
          : {}),
      ...(pathLocales.length > 1
        ? {
            alternates: { languages: hreflangLanguages(pathLocales, path) },
          }
        : {}),
    }));
  });
}
