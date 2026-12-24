import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { CsrfField } from '@/components/CsrfField';
import { Badge, Card, Empty, Lede, Outcome, PageHeader, TableScroll } from '@/components/ui';
import { guardMutation } from '@/lib/csrf';
import {
  BOARD_STATUSES,
  boardChangelog,
  boardPosts,
  deleteBoardPost,
  deleteChangelogEntry,
  saveChangelogEntry,
  setBoardPostStatus,
} from '@/lib/data';

export const dynamic = 'force-dynamic';

/**
 * Moderating the public feedback board and writing the changelog.
 *
 * Posts are the newest 50. Setting a status moves a post between the website's
 * Planned / In progress / Shipped columns (/roadmap); deleting removes it with its
 * votes and comments, which is the answer to spam. A changelog entry is
 * published at the date given (blank is now); link the posts it shipped by pasting
 * their ids (the last part of the post's web address), comma separated.
 */
export default async function Board({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { error, saved } = await searchParams;
  const [posts, entries] = await Promise.all([boardPosts(), boardChangelog()]);

  // Every action finishes the same way: back to this page, with the outcome.
  async function run(formData: FormData, work: () => Promise<void>) {
    let failure: string | null = null;
    try {
      await guardMutation(formData);
      await work();
    } catch (caught) {
      failure = caught instanceof Error ? caught.message : String(caught);
    }
    if (failure) redirect(`/board?error=${encodeURIComponent(failure)}`);
    revalidatePath('/board');
    redirect('/board?saved=1');
  }

  async function status(formData: FormData) {
    'use server';
    await run(formData, () =>
      setBoardPostStatus(String(formData.get('id') ?? ''), String(formData.get('status') ?? '')),
    );
  }
  async function removePost(formData: FormData) {
    'use server';
    await run(formData, () => deleteBoardPost(String(formData.get('id') ?? '')));
  }
  async function publish(formData: FormData) {
    'use server';
    await run(formData, () =>
      saveChangelogEntry({
        title: String(formData.get('title') ?? ''),
        body: String(formData.get('body') ?? ''),
        publishedAt: String(formData.get('published_at') ?? ''),
        postIds: String(formData.get('post_ids') ?? '').split(','),
      }),
    );
  }
  async function removeEntry(formData: FormData) {
    'use server';
    await run(formData, () => deleteChangelogEntry(String(formData.get('id') ?? '')));
  }

  return (
    <main className="page">
      <PageHeader eyebrow="Growth" title="Feedback board" />
      <Outcome error={error} done={saved ? 'Saved.' : undefined} />
      <Lede>
        The public board at openwaves.ai/feedback. Change a post&apos;s status to move it on the
        roadmap, delete spam, and write what shipped in the changelog.
      </Lede>

      <Card title="Write a changelog entry">
        <form action={publish} className="nf">
          <CsrfField />
          <label className="field">
            <span>Title</span>
            <input type="text" name="title" maxLength={160} required aria-label="Title" />
          </label>
          <label className="field">
            <span>
              What changed (paragraphs, and lines starting with &quot;- &quot; for bullets)
            </span>
            <textarea name="body" rows={6} maxLength={20000} aria-label="Text" />
          </label>
          <div className="nf-grid nf-2">
            <label className="field">
              <span>Published (blank means now)</span>
              <input type="datetime-local" name="published_at" aria-label="Publish date" />
            </label>
            <label className="field">
              <span>Posts it shipped (ids, comma separated)</span>
              <input type="text" name="post_ids" aria-label="Linked post ids" />
            </label>
          </div>
          <button type="submit" className="btn">
            Publish
          </button>
        </form>
      </Card>

      {entries.length > 0 && (
        <Card title="Changelog">
          <TableScroll>
            <table>
              <caption className="sr-only">Changelog entries, newest first</caption>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td>{e.published_at.slice(0, 10)}</td>
                    <td>{e.title}</td>
                    <td>
                      <form action={removeEntry}>
                        <CsrfField />
                        <input type="hidden" name="id" value={e.id} />
                        <button type="submit" className="btn">
                          Delete
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </Card>
      )}

      {posts.length === 0 ? (
        <Empty title="No posts yet" migration="20270423090000_feedback_board">
          Posts appear here as people add them on the website.
        </Empty>
      ) : (
        <Card title="Posts, newest first">
          <TableScroll>
            <table>
              <caption className="sr-only">Feedback posts</caption>
              <thead>
                <tr>
                  <th scope="col">Post</th>
                  <th scope="col">Votes</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {posts.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <a href={`https://openwaves.ai/en/feedback/${p.id}`}>{p.title}</a>
                      <div className="muted">
                        {p.author} · {p.category} · {p.comment_count} comments
                      </div>
                      <code>{p.id}</code>
                    </td>
                    <td>{p.vote_count}</td>
                    <td>
                      <form action={status} className="row">
                        <CsrfField />
                        <input type="hidden" name="id" value={p.id} />
                        <select name="status" defaultValue={p.status} aria-label="Status">
                          {BOARD_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s.replace('_', ' ')}
                            </option>
                          ))}
                        </select>
                        <button type="submit" className="btn">
                          Save
                        </button>
                      </form>
                    </td>
                    <td>
                      <form action={removePost}>
                        <CsrfField />
                        <input type="hidden" name="id" value={p.id} />
                        <button type="submit" className="btn">
                          Delete
                        </button>
                      </form>
                      {p.status === 'closed' && <Badge>closed</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </Card>
      )}
    </main>
  );
}
