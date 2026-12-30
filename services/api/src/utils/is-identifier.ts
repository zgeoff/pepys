// A query of one word that holds a digit, such as a commit hash, `acme/api#412` or a ticket key.
export function isIdentifier(query: string): boolean {
  return /^\S*\p{Nd}\S*$/u.test(query);
}
