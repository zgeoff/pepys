// `<owner>/<repo>#<number>` of a URL with the path `/<owner>/<repo>/<segment>/<number>`, such as a
// pull request's or an issue's, from its alias form.
export function findNumberedAlias(
  url: string,
  segment: 'issues' | 'pull',
  number: number,
): string | undefined {
  const parts = url.split('/');
  const [scheme, gap, host, owner, repository, kind, last] = parts;

  if (parts.length !== 7 || scheme === undefined || !scheme.endsWith(':') || gap !== '') {
    return undefined;
  }

  if (host === undefined || host === '' || owner === undefined || owner === '') {
    return undefined;
  }

  if (repository === undefined || repository === '') {
    return undefined;
  }

  if (kind !== segment || last !== `${number}`) {
    return undefined;
  }

  return `${owner}/${repository}#${number}`;
}
