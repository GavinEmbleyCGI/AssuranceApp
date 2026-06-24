/**
 * HTML to Markdown Converter
 *
 * Converts HTML content to Markdown format for ADO work item fields.
 * Used for auto-converting HTML fields to markdown when syncing.
 */

import TurndownService from 'turndown';
import { isHtmlContent } from './html-detection.js';

const turndown = new TurndownService({
  headingStyle: 'atx',        // Use # style headings
  bulletListMarker: '-',      // Use - for lists
  codeBlockStyle: 'fenced',   // Use ``` for code blocks
  emDelimiter: '*',           // Use * for emphasis
  strongDelimiter: '**',      // Use ** for strong
});

// Configure turndown to handle ADO-specific HTML patterns
turndown.addRule('adoSpan', {
  filter: ['span'],
  replacement: (content) => content,
});

// Remove empty divs that ADO sometimes creates.
// IMPORTANT: do NOT strip divs whose only "content" is a meaningful element
// like <img>, <iframe>, <video> etc. — those have no text content but are
// not visually empty and stripping them silently deletes embedded media.
turndown.addRule('emptyDiv', {
  filter: (node) => {
    if (node.nodeName !== 'DIV') return false;
    if (node.textContent?.trim()) return false;
    if ((node as any).querySelector?.('img, iframe, video, audio, picture, embed, object, svg, canvas')) {
      return false;
    }
    return true;
  },
  replacement: () => '',
});

/**
 * Convert HTML content to Markdown
 *
 * @param html - HTML content string
 * @returns Markdown formatted string
 */
export function htmlToMarkdown(html: string): string {
  if (!html?.trim()) return '';

  try {
    // Preserve HTML comments through Turndown (which drops Comment nodes by default)
    // Replace with placeholders before conversion, restore after
    const comments: string[] = [];
    const preserved = html.replace(/<!--[\s\S]*?-->/g, (match) => {
      comments.push(match);
      return `\n%%HTML_COMMENT_${comments.length - 1}%%\n`;
    });

    let markdown = turndown.turndown(preserved);

    // Restore HTML comments from placeholders
    markdown = markdown.replace(/%%HTML_COMMENT_(\d+)%%/g, (_match, index) => {
      return comments[parseInt(index, 10)] || '';
    });

    // Clean up excessive newlines
    return markdown.replace(/\n{3,}/g, '\n\n').trim();
  } catch (error) {
    // If conversion fails, return the original content stripped of HTML tags
    console.error('HTML to markdown conversion failed, stripping tags:', error);
    return html.replace(/<[^>]*>/g, '').trim();
  }
}

/**
 * Auto-convert HTML fields to markdown in ADO
 *
 * This function:
 * 1. Converts HTML content to markdown using turndown
 * 2. Updates the field value in ADO with the converted content
 * 3. Sets the field format to Markdown (irreversible)
 *
 * @param service - Azure DevOps service instance
 * @param project - Project name
 * @param workItemId - Work item ID
 * @param currentFields - Current field values from ADO
 * @param fieldsToConvert - Fields to check and convert if HTML
 * @returns Array of field names that were converted
 */
export async function autoConvertFieldsToMarkdown(
  service: { updateWorkItem: (project: string, workItemId: number, operations: any[]) => Promise<any> },
  project: string,
  workItemId: number,
  currentFields: Record<string, any>,
  fieldsToConvert: string[]
): Promise<string[]> {
  const patchOperations: any[] = [];
  const convertedFields: string[] = [];

  for (const field of fieldsToConvert) {
    const content = currentFields[field];
    if (content && isHtmlContent(content)) {
      const markdownContent = htmlToMarkdown(content);

      // Update content with converted markdown
      patchOperations.push({
        op: 'replace',
        path: `/fields/${field}`,
        value: markdownContent,
      });

      // Set format to markdown (irreversible)
      patchOperations.push({
        op: 'add',
        path: `/multilineFieldsFormat/${field}`,
        value: 'Markdown',
      });

      convertedFields.push(field);
    }
  }

  if (patchOperations.length > 0) {
    await service.updateWorkItem(project, workItemId, patchOperations);
    console.error(`Auto-converted ${convertedFields.length} HTML field(s) to markdown for work item #${workItemId}: ${convertedFields.join(', ')}`);
  }

  return convertedFields;
}
