import { visit } from 'unist-util-visit';
import type { PhrasingContent, Root, Text } from 'mdast';
import { CITATION_REGEX } from '../citations';

declare module 'mdast' {
  interface PhrasingContentMap {
    citationRef: CitationRef;
  }
}

export interface CitationRef {
  type: 'citationRef';
  data: {
    hName: 'cite';
    hProperties: {
      'data-index': string;
      'data-chunk'?: string; // 证据块序号，例如 "02"；旧格式 [3·B] 没有这个属性
      'data-tier': string;
    };
  };
  children: [];
}

export function remarkCitations() {
  return (tree: Root) => {
    visit(tree, 'text', (node: Text, index, parent) => {
      if (!parent || index === undefined) return;

      const text = node.value;
      CITATION_REGEX.lastIndex = 0;
      if (!CITATION_REGEX.test(text)) return;

      const newNodes: PhrasingContent[] = [];
      let lastIndex = 0;
      CITATION_REGEX.lastIndex = 0;

      let match: RegExpExecArray | null;
      while ((match = CITATION_REGEX.exec(text)) !== null) {
        const [full, num, chunk, tier] = match;
        const start = match.index;
        const end = start + full.length;

        if (start > lastIndex) {
          newNodes.push({ type: 'text', value: text.slice(lastIndex, start) });
        }

        newNodes.push({
          type: 'citationRef',
          data: {
            hName: 'cite',
            hProperties: {
              'data-index': num,
              ...(chunk !== undefined ? { 'data-chunk': chunk } : {}),
              'data-tier': tier,
            },
          },
          children: [],
        } as CitationRef as PhrasingContent);

        lastIndex = end;
      }

      if (lastIndex < text.length) {
        newNodes.push({ type: 'text', value: text.slice(lastIndex) });
      }

      parent.children.splice(index, 1, ...newNodes);
      return index + newNodes.length;
    });
  };
}
