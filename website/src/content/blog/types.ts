/** One block of a post body: a paragraph, a heading, or a bullet list. */
export type Block = string | { h: string } | { list: string[] };

export type Post = {
  slug: string;
  title: string;
  /** The search-result title when the headline is too long for one (about 60 characters). */
  seoTitle?: string;
  description: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  author: 'The Waves team';
  tags: string[];
  body: Block[];
};
