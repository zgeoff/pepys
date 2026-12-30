// The form of an alias, as `get_entity` looks one up: no outer whitespace, lowercase, and no
// trailing slash. GitHub matches an owner and a repository in any case.
export function toAlias(text: string): string {
  const alias = text.trim().toLowerCase();

  return alias.endsWith('/') ? alias.slice(0, -1) : alias;
}
