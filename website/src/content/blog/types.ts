/** One block of a post body: a paragraph, a heading, or a bullet list. */
export type Block = string | { h: string } | { list: string[] };

export type Post = {
  slug: string;
  title: string;
  description: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  author: 'The Waves team';
  tags: string[];
  body: Block[];
};
