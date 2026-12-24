import type { MetadataRoute } from 'next';

import { answersUpdated } from '@/content/answers';
import { posts } from '@/content/blog';
import { competitors, compareSlug } from '@/content/competitors';
import { tools } from '@/content/tools';
import { useCases } from '@/content/use-cases';
import { routeLocales } from '@/lib/route-locales';
import { absoluteUrl, hreflangLanguages } from '@/lib/site';

// `/delete-account` is listed on purpose. Google Play requires the deletion URL
// to be publicly reachable and findable, and a page reachable only by someone
// who already has the link is neither.
// `/mcp` is listed for the same reason as the line above it, minus the
// obligation: somebody whose assistant refuses to connect goes looking for the
// page, and a help page nobody can find is a support email instead.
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
  '/expense-splitting-app-comparison',
  '/best-bill-splitting-apps',
  '/best-travel-expense-apps',
  '/open-source',
  '/invite',
  '/pricing',
  '/about',
  '/calculators',
  '/split-bill-calculator',
  '/rent-split-calculator',
  '/trip-expense-calculator',
  '/restaurant-bill-calculator',
  '/used-furniture-price-calculator',
  '/guest-stay-cost-calculator',
  '/noisy-neighbour-cost-calculator',
  '/contents-insurance-calculator',
  ...tools.map((t) => `/${t.slug}`),
  '/press',
  '/feedback',
  '/roadmap',
  '/changelog',
  '/answers',
  '/use-cases',
  ...useCases.map((u) => `/use-cases/${u.slug}`),
  '/blog',
  ...posts.map((p) => `/blog/${p.slug}`),
];

// lastModified is set only where a real per-page date exists: a post's own date
// and the date /answers was last checked against the app. Every other page
// leaves it out; a shared batch date (or `new Date()` on every build) would
// claim pages changed together when they did not, and teach crawlers to ignore it.
// No changefreq or priority: search engines ignore both.
// English-only routes are listed once with no hreflang alternates.
export default function sitemap(): MetadataRoute.Sitemap {
  return paths.flatMap((path) => {
    const pathLocales = routeLocales(path);
    const posted = blogDate(path);
    return pathLocales.map((locale) => ({
      url: absoluteUrl(`/${locale}${path}`),
      ...(posted ? { lastModified: new Date(posted) } : {}),
      ...(path === '/answers' ? { lastModified: new Date(answersUpdated) } : {}),
      ...(pathLocales.length > 1
        ? {
            alternates: { languages: hreflangLanguages(pathLocales, path) },
          }
        : {}),
    }));
  });
}
