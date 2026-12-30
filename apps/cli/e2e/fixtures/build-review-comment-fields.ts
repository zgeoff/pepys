// The fields of the first comment of a review thread on the pull request with the number. Its GitHub
// ID follows from the number.
export function buildReviewCommentFields(number: number, createdAt: string) {
  const id = 5_100_000 + number;

  return {
    id,
    body: 'This depth looks shallow.',
    path: 'charts/tides.md',
    html_url: `https://github.example/Acme/Harbour/pull/${number}#discussion_r${id}`,
    pull_request_review_id: 3_100_000 + number,
    user: { id: 5502 },
    created_at: createdAt,
    updated_at: createdAt,
  };
}
