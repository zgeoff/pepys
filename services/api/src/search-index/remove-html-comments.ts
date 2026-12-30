// A description template leaves its instructions in HTML comments, which say nothing about the record.
export function removeHTMLComments(text: string): string {
  return text.replaceAll(/<!--[\s\S]*?-->/gu, '');
}
