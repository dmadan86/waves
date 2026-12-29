/** One block of a post body: a paragraph, a heading, a bullet list, or an illustration. */
export type Block =
  | string
  | { h: string }
  | { list: string[] }
  | { img: string; alt: string; width: number; height: number };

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
