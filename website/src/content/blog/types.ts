/** One block of a post body: a paragraph, a heading, a bullet list, a table, a link, or an illustration. */
export type Block =
  | string
  | { h: string }
  | { list: string[] }
  /** `caption` names the table for readers and screen readers; the first cell of a row is its header. */
  | { table: { caption: string; head: string[]; rows: string[][] } }
  /** A paragraph that is one link: a page of this site ("/en/...") or a full URL. */
  | { link: string; text: string }
  /** A short silent film from public/films (see LazyVideo), also sent as VideoObject structured data. */
  | { film: string; name: string; seconds: number; caption: string }
  /** `phone` keeps a phone screen near its real size instead of the full column width. */
  | { img: string; alt: string; width: number; height: number; phone?: true; caption?: string };

export type Post = {
  slug: string;
  title: string;
  /** The search-result title when the headline is too long for one (about 60 characters). */
  seoTitle?: string;
  description: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** ISO date of the last content change (the file's last commit), YYYY-MM-DD. */
  updated: string;
  author: 'The Waves team';
  tags: string[];
  /** Hero illustration under /public, shown under the title and used as the schema image. */
  image?: { src: string; alt: string; width: number; height: number };
  /** Answer-first summary at the top, for readers and answer engines. */
  takeaways?: string[];
  /** Shown at the end and sent as FAQPage structured data. */
  faq?: { q: string; a: string }[];
  body: Block[];
  /** Pages on this site that carry the topic further, linked under the post. */
  links?: { href: string; title: string; body: string }[];
};
