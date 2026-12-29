import { Fragment, useMemo } from "react";
import type { ReactNode } from "react";
import type { Definition, Nodes, Parents, Root } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";

import { splitLinks } from "../../utils/taskLinks";
import { isSlowMarkdown } from "../../utils/taskMarkdownLimits";

const NESTING_LIMIT = 100;

interface TaskMarkdownProps {
  text: string;
  onOpenLink: (url: string) => void;
}

interface RenderContext {
  onOpenLink: (url: string) => void;
  definitions: ReadonlyMap<string, string>;
}

export function TaskMarkdown({ text, onOpenLink }: TaskMarkdownProps) {
  const root = useMemo(() => parseNotes(text), [text]);
  const definitions = useMemo(() => getDefinitions(root), [root]);

  const context = { onOpenLink, definitions };

  return (
    <div className="task-markdown">
      {root ? (
        renderChildren(root, context)
      ) : (
        <p className="task-markdown__plain">{renderText(text, context)}</p>
      )}
    </div>
  );
}

function isTooDeep(node: Nodes, levels: number): boolean {
  if (!("children" in node)) return false;

  return levels === 0 || node.children.some((child) => isTooDeep(child, levels - 1));
}

function parseNotes(text: string): Root | null {
  if (isSlowMarkdown(text)) return null;

  const root = fromMarkdown(text);
  return isTooDeep(root, NESTING_LIMIT) ? null : root;
}

function getDefinitions(root: Root | null): ReadonlyMap<string, string> {
  return new Map(
    (root?.children ?? [])
      .filter((node): node is Definition => node.type === "definition")
      .map((node) => [node.identifier, node.url]),
  );
}

function renderChildren(node: Parents, context: RenderContext, linked = false): ReactNode {
  return node.children.map((child, index) => (
    <Fragment key={index}>{renderNode(child, context, linked)}</Fragment>
  ));
}

function renderLink(url: string | undefined, content: ReactNode, { onOpenLink }: RenderContext) {
  if (!url || splitLinks(url)[0]?.url !== url) return content;

  return (
    <a
      href={url}
      title={url}
      rel="noreferrer"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onOpenLink(url);
      }}
    >
      {content}
    </a>
  );
}

function renderText(value: string, context: RenderContext): ReactNode {
  return splitLinks(value).map(({ text, url }, index) => (
    <Fragment key={index}>{url ? renderLink(url, text, context) : text}</Fragment>
  ));
}

function renderNode(node: Nodes, context: RenderContext, linked: boolean): ReactNode {
  switch (node.type) {
    case "text":
      return linked ? node.value : renderText(node.value, context);
    case "html":
      return node.value;
    case "heading":
      return (
        <p role="heading" aria-level={node.depth + 2} data-heading={Math.min(node.depth, 3)}>
          {renderChildren(node, context)}
        </p>
      );
    case "paragraph":
      return <p>{renderChildren(node, context)}</p>;
    case "blockquote":
      return <blockquote>{renderChildren(node, context)}</blockquote>;
    case "list":
      return node.ordered ? (
        <ol start={node.start ?? 1}>{renderChildren(node, context)}</ol>
      ) : (
        <ul>{renderChildren(node, context)}</ul>
      );
    case "listItem":
      return <li>{renderChildren(node, context)}</li>;
    case "emphasis":
      return <em>{renderChildren(node, context, linked)}</em>;
    case "strong":
      return <strong>{renderChildren(node, context, linked)}</strong>;
    case "inlineCode":
      return <code>{node.value}</code>;
    case "code":
      return (
        <pre>
          <code>{node.value}</code>
        </pre>
      );
    case "break":
      return <br />;
    case "thematicBreak":
      return <hr />;
    case "link":
      return renderLink(node.url, renderChildren(node, context, true), context);
    case "linkReference":
      return renderLink(
        context.definitions.get(node.identifier),
        renderChildren(node, context, true),
        context,
      );
    case "image":
      return renderLink(node.url, node.alt || node.url, context);
    case "imageReference":
      return renderLink(context.definitions.get(node.identifier), node.alt ?? "", context);
    default:
      return null;
  }
}
