import type { ReactNode } from 'react';
import { sanitizeHttpsUrl } from '@/lib/url';

/**
 * Prefer Chinese section when release notes contain both Chinese and English sections.
 * Falls back to full original text (English or mixed) when no dedicated Chinese block exists.
 */
export function pickPreferredReleaseNotes(raw?: string): string {
  let text = String(raw || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<a\s+[^>]*><\/a>/gi, '')
    .replace(/\r\n/g, '\n')
    .trim();
  if (!text) return '';

  // Remove top bilingual switcher lines such as "English | 简体中文" or "**目录 / Contents**：..."
  text = text
    .replace(
      /^(?:(?:\[?English\]?(?:\([^)]*\))?)\s*[|｜·/]\s*(?:\[?(?:简体中文|中文|繁體中文)\]?(?:\([^)]*\))?)|(?:\[?(?:简体中文|中文|繁體中文)\]?(?:\([^)]*\))?)\s*[|｜·/]\s*(?:\[?English\]?(?:\([^)]*\))?))\s*\n+/i,
      ''
    )
    .replace(/^\*{0,2}目录\s*\/\s*Contents\*{0,2}\s*[:：][^\n]*\n+/im, '')
    .trim();

  const countZh = (s: string) => (s.match(/[\u4e00-\u9fff]/g) || []).length;
  const zhCount = countZh(text);
  if (zhCount < 15) return text;

  const lines = text.split('\n');
  const zhHeadingRe =
    /^#{1,4}\s*(?:简体中文|中文(?:\s*(?:版|版本|说明|更新|日志|[/／·|-].*))?|更新日志|更新内容|更新说明|发行说明|主要更新|核心修复与优化)\s*$/i;
  const enHeadingRe =
    /^#{1,3}\s*(?:english(?:\s*(?:version|notes|changelog|[/／·|-].*))?|changelog\s*\(en\)|release\s+notes\s*\(en\)|what'?s\s+changed\s*\(en\))\s*$/i;

  // Case 1: Explicit Chinese heading exists (supports English-first, Chinese-second releases)
  let firstZhIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (zhHeadingRe.test(lines[i].trim())) {
      firstZhIdx = i;
      break;
    }
  }
  if (firstZhIdx !== -1) {
    const beforeText = lines.slice(0, firstZhIdx).join('\n');
    const beforeLatin = (beforeText.match(/[A-Za-z]/g) || []).length;
    const beforeZh = countZh(beforeText);
    const shouldDropBefore =
      firstZhIdx > 0 &&
      beforeLatin >= 40 &&
      (beforeZh <= Math.max(8, beforeLatin * 0.08) || /#{1,3}\s*English\b/i.test(beforeText));

    let endIdx = lines.length;
    for (let j = firstZhIdx + 1; j < lines.length; j++) {
      if (enHeadingRe.test(lines[j].trim())) {
        endIdx = j;
        break;
      }
    }

    if (shouldDropBefore) {
      const headingLine = lines[firstZhIdx].trim();
      const isGenericLangHeader = /^#{1,4}\s*(?:简体中文|中文)\s*$/i.test(headingLine);
      const startLine = isGenericLangHeader ? firstZhIdx + 1 : firstZhIdx;
      const zhBlock = lines.slice(startLine, endIdx).join('\n').replace(/\n*[-*_]{3,}\s*$/, '').trim();
      if (countZh(zhBlock) >= 15) return zhBlock;
    } else if (endIdx < lines.length) {
      const zhBlock = lines.slice(0, endIdx).join('\n').replace(/\n*[-*_]{3,}\s*$/, '').trim();
      if (countZh(zhBlock) >= 15) return zhBlock;
    }
  }

  // Case 2: If there is an explicit English heading section after substantial Chinese text, trim the English duplicate.
  let zhSeenBeforeHeading = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const isEnSectionHeading =
      enHeadingRe.test(line) ||
      /^(?:#{1,4}\s*)?(?:english(?:\s+(?:version|notes|changelog))?|changelog\s*\(en\)|what'?s\s+changed(?:\s*\(en\))?)[:\s]*$/i.test(
        line
      ) ||
      /^[-*_]{3,}\s*$/.test(line);

    if (isEnSectionHeading && zhSeenBeforeHeading >= 15) {
      const rest = lines.slice(i + 1).join('\n');
      const restZh = countZh(rest);
      const restLatin = (rest.match(/[A-Za-z]/g) || []).length;
      if (restLatin >= 40 && restZh <= Math.max(5, restLatin * 0.06)) {
        return lines.slice(0, i).join('\n').trim();
      }
    }

    zhSeenBeforeHeading += countZh(line);
  }

  return text;
}

/**
 * Render safe inline markdown tokens (**bold**, `code`, [label](https://...)) without dangerouslySetInnerHTML.
 */
function renderInline(line: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let idx = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    if (match[2] !== undefined) {
      nodes.push(
        <strong
          key={`${keyPrefix}-b-${idx}`}
          className="font-semibold"
          style={{ color: 'var(--polaris-text)' }}
        >
          {match[2]}
        </strong>
      );
    } else if (match[3] !== undefined) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="px-1 py-0.5 rounded font-mono text-[11px]"
          style={{
            backgroundColor: 'var(--polaris-bg)',
            color: 'var(--polaris-text)'
          }}
        >
          {match[3]}
        </code>
      );
    } else if (match[4] !== undefined && match[5] !== undefined) {
      const safe = sanitizeHttpsUrl(match[5]);
      if (safe) {
        nodes.push(
          <a
            key={`${keyPrefix}-a-${idx}`}
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="underline underline-offset-2"
            style={{ color: 'var(--polaris-text)' }}
          >
            {match[4]}
          </a>
        );
      } else {
        nodes.push(match[4]);
      }
    }
    lastIndex = pattern.lastIndex;
    idx += 1;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

interface Props {
  text?: string;
}

/**
 * Pure React Markdown renderer for GitHub / AltSource release notes.
 * Never exposes raw `##`, `###`, `**`, or backtick markers.
 */
export default function ReleaseNotesView({ text }: Props) {
  const preferred = pickPreferredReleaseNotes(text);
  if (!preferred) {
    return <p style={{ color: 'var(--polaris-muted)' }}>暂无更新说明</p>;
  }

  const lines = preferred.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: ReactNode[] = [];
  let listKind: 'ul' | 'ol' | null = null;
  let blockKey = 0;

  const flushList = () => {
    if (!listKind || listItems.length === 0) return;
    if (listKind === 'ol') {
      blocks.push(
        <ol
          key={`ol-${blockKey++}`}
          className="list-decimal pl-4 space-y-1 leading-relaxed break-words"
          style={{ color: 'var(--polaris-muted)' }}
        >
          {listItems}
        </ol>
      );
    } else {
      blocks.push(
        <ul
          key={`ul-${blockKey++}`}
          className="list-disc pl-4 space-y-1 leading-relaxed break-words"
          style={{ color: 'var(--polaris-muted)' }}
        >
          {listItems}
        </ul>
      );
    }
    listItems = [];
    listKind = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushList();
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      flushList();
      blocks.push(
        <hr
          key={`hr-${blockKey++}`}
          className="border-t my-1.5"
          style={{ borderColor: 'var(--polaris-border)' }}
        />
      );
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      flushList();
      blocks.push(
        <div
          key={`h-${blockKey++}`}
          className="font-semibold pt-1 leading-snug"
          style={{ color: 'var(--polaris-text)' }}
        >
          {renderInline(headingMatch[1].trim(), `h-${i}`)}
        </div>
      );
      continue;
    }

    const quoteMatch = trimmed.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushList();
      blocks.push(
        <blockquote
          key={`q-${blockKey++}`}
          className="pl-2.5 border-l-2 leading-relaxed break-words"
          style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
        >
          {renderInline(quoteMatch[1], `q-${i}`)}
        </blockquote>
      );
      continue;
    }

    const ulMatch = trimmed.match(/^(?:[-*+•]|·)\s+(.+)$/);
    if (ulMatch) {
      if (listKind !== 'ul') {
        flushList();
        listKind = 'ul';
      }
      listItems.push(
        <li key={`li-${i}`}>{renderInline(ulMatch[1], `ul-${i}`)}</li>
      );
      continue;
    }

    const olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      if (listKind !== 'ol') {
        flushList();
        listKind = 'ol';
      }
      listItems.push(
        <li key={`li-${i}`}>{renderInline(olMatch[1], `ol-${i}`)}</li>
      );
      continue;
    }

    flushList();
    blocks.push(
      <p
        key={`p-${blockKey++}`}
        className="leading-relaxed break-words"
        style={{ color: 'var(--polaris-muted)' }}
      >
        {renderInline(trimmed, `p-${i}`)}
      </p>
    );
  }

  flushList();

  return <div className="space-y-1.5 text-xs">{blocks}</div>;
}
