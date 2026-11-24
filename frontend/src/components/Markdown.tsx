import { useLocale } from "../locale";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { markdownWithMath } from "./MathText";
import type { Source } from "../types";

// Liên kết mở tab mới; HTML thô trong câu trả lời bị bỏ qua (skipHtml) để không chạy nội dung lạ
const COMPONENTS: Components = {
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
  table: ({ node: _node, ...props }) => (
    <div className="md-table"><table {...props} /></div>
  ),
};

const INLINE: Components = { ...COMPONENTS, p: ({ node: _node, ...props }) => <span {...props} /> };
const KATEX: [typeof rehypeKatex, { throwOnError: boolean }] = [rehypeKatex, { throwOnError: false }];
const SOURCE_PREFIX = "#office-source-";

interface MarkdownNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: MarkdownNode[];
}

function sourceLinks(known: ReadonlyMap<string, Source>) {
  return function transform(tree: MarkdownNode) {
    function visit(node: MarkdownNode) {
      if (!node.children || ["a", "code", "pre", "math"].includes(node.tagName ?? "")) return;
      node.children = node.children.flatMap((child) => {
        if (child.type !== "text") {
          visit(child);
          return [child];
        }
        return (child.value ?? "").split(/(\[S\d+\])/).map((value): MarkdownNode => {
          const id = value.slice(1, -1);
          if (!known.has(id) || value !== `[${id}]`) return { type: "text", value };
          return { type: "element", tagName: "a", properties: { href: SOURCE_PREFIX + id },
            children: [{ type: "text", value: id }] };
        });
      });
    }
    visit(tree);
  };
}

/** Hiển thị Markdown (in đậm, mã, danh sách, bảng, công thức $...$) trong trả lời của trợ lý. */
export function Markdown({ text, inline = false, sources, onOpenSource }: {
  text: string; inline?: boolean; sources?: Source[]; onOpenSource?: (source: Source) => void;
}) {
  const { t: tr } = useLocale();
  const base = inline ? INLINE : COMPONENTS;
  const known = new Map(sources?.map((source) => [source.id, source]));
  const components: Components = known.size && onOpenSource ? {
    ...base,
    a: ({ node: _node, href, children, ...props }) => {
      const source = href?.startsWith(SOURCE_PREFIX) ? known.get(href.slice(SOURCE_PREFIX.length)) : undefined;
      if (!source) return <a {...props} href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
      const target = source.target;
      const label = target.kind === "docx" ? tr("Đoạn {0}", target.paragraph + 1) : `${target.sheet} · ${target.range}`;
      return <button type="button" className="source-link" onClick={() => onOpenSource(source)}>{source.file_name} · {label}</button>;
    },
  } : base;
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={known.size ? [[sourceLinks, known], KATEX] : [KATEX]}
      components={components} skipHtml>
      {markdownWithMath(text)}
    </ReactMarkdown>
  );
}
