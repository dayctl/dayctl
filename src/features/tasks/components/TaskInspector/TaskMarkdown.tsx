import { Fragment, useMemo } from "react";
import type { ReactNode } from "react";
import type { Definition, Nodes, Parents, Root } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";

import { splitLinks } from "../../utils/taskLinks";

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

  return <div className="task-markdown">{renderChildren(root, { onOpenLink, definitions })}</div>;
}

function isTooDeep(node: Nodes, levels: number): boolean {
  if (!("children" in node)) return false;

  return levels === 0 || node.children.some((child) => isTooDeep(child, levels - 1));
}

function parseNotes(text: string): Root {
  const root = fromMarkdown(text);
  if (!isTooDeep(root, NESTING_LIMIT)) return root;

  return {
    type: "root",
    children: [{ type: "paragraph", children: [{ type: "text", value: text }] }],
  };
}

function getDefinitions(root: Root): ReadonlyMap<string, string> {
  return new Map(
    root.children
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

function renderNode(node: Nodes, context: RenderContext, linked: boolean): ReactNode {
  switch (node.type) {
    case "text":
      return linked
        ? node.value
        : splitLinks(node.value).map(({ text, url }, index) => (
            <Fragment key={index}>{url ? renderLink(url, text, context) : text}</Fragment>
          ));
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
