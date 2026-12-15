/** One block of a post body: a paragraph, a heading, or a bullet list. */
export type Block = string | { h: string } | { list: string[] };

export type Post = {
  slug: string;
  title: string;
  description: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** ISO date of the last content change (the file's last commit), YYYY-MM-DD. */
  updated: string;
  author: 'The Waves team';
  tags: string[];
  body: Block[];
};
