import { getSchema } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { articleExtensions, isArticleImage } from "./article-extensions.ts";
import { articleDocumentSchema, documentFromNote } from "./studio.ts";

const articleSchema = getSchema(articleExtensions);
const markdownManager = new MarkdownManager({ extensions: articleExtensions });

export function validateArticleDocument(input: unknown) {
  const document = articleDocumentSchema.parse(input);
  const tree = articleSchema.nodeFromJSON(document);
  tree.check();
  tree.descendants((node) => {
    if (node.type.name === "image" && !isArticleImage(node.attrs.src)) {
      throw new Error("Для изображений статьи нужны HTTPS-ссылки.");
    }
  });
  return document;
}

export function importArticleDocument(text: string, markdown: boolean) {
  return validateArticleDocument(markdown ? markdownManager.parse(text) : documentFromNote(text));
}
