"use client";

import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import { useState, type FormEvent } from "react";
import { articleExtensions, isArticleImage } from "@/lib/article-extensions";
import { Button } from "@/components/ui/button";

export function ArticleEditor({
  initial, onChange, saveToFolder,
}: { initial: JSONContent; onChange: (next: JSONContent) => void; saveToFolder: (markdown: string) => Promise<string> }) {
  const [attachment, setAttachment] = useState<"link" | "image" | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const editor = useEditor({
    extensions: [...articleExtensions, Markdown],
    immediatelyRender: false,
    content: initial,
    editorProps: { attributes: { "aria-label": "Текст статьи", role: "textbox", "aria-multiline": "true" } },
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
  });
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold") ?? false,
      italic: editor?.isActive("italic") ?? false,
      heading: editor?.isActive("heading", { level: 2 }) ?? false,
      list: editor?.isActive("bulletList") ?? false,
    }),
  });

  if (!editor) return <p className="studio-empty">Загружаем редактор…</p>;
  const current = editor;

  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(current.getMarkdown());
      setMessage("Markdown скопирован.");
    } catch {
      setMessage("Буфер обмена недоступен. Скачайте файл Markdown.");
    }
  }

  function downloadMarkdown() {
    const url = URL.createObjectURL(new Blob([current.getMarkdown()], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "balans-article.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function writeMarkdown() {
    setSaving(true);
    setMessage("");
    try {
      const path = await saveToFolder(current.getMarkdown());
      setMessage(`Файл сохранён: ${path}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось записать Markdown.");
    } finally {
      setSaving(false);
    }
  }

  function insertAttachment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const url = String(data.get("url") ?? "").trim();
    setMessage("");
    if (!isArticleImage(url)) {
      setMessage("Введите действительную HTTPS-ссылку.");
      return;
    }
    if (attachment === "image") {
      current.chain().focus().setImage({ src: url, alt: String(data.get("alt") ?? "") }).run();
    } else if (current.state.selection.empty) {
      current.chain().focus().insertContent({ type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] }).run();
    } else {
      current.chain().focus().setLink({ href: url }).run();
    }
    setAttachment(null);
  }

  return (
    <div className="article-editor">
      <div className="editor-toolbar" role="group" aria-label="Форматирование статьи">
        <Button variant="ghost" aria-pressed={active?.heading} onClick={() => current.chain().focus().toggleHeading({ level: 2 }).run()}>Заголовок</Button>
        <Button variant="ghost" aria-pressed={active?.bold} onClick={() => current.chain().focus().toggleBold().run()}>Жирный</Button>
        <Button variant="ghost" aria-pressed={active?.italic} onClick={() => current.chain().focus().toggleItalic().run()}>Курсив</Button>
        <Button variant="ghost" aria-pressed={active?.list} onClick={() => current.chain().focus().toggleBulletList().run()}>Список</Button>
        <Button variant="ghost" aria-expanded={attachment === "link"} onClick={() => setAttachment(attachment === "link" ? null : "link")}>Ссылка</Button>
        <Button variant="ghost" aria-expanded={attachment === "image"} onClick={() => setAttachment(attachment === "image" ? null : "image")}>Изображение</Button>
      </div>
      {attachment && (
        <form className="idea-form editor-attachment" onSubmit={insertAttachment} key={attachment}>
          <label htmlFor="article-attachment-url">HTTPS-ссылка</label>
          <input id="article-attachment-url" name="url" type="url" required maxLength={2048} />
          {attachment === "image" && (
            <><label htmlFor="article-image-alt">Описание изображения</label><input id="article-image-alt" name="alt" maxLength={250} /></>
          )}
          <Button type="submit">Вставить</Button>
        </form>
      )}
      <EditorContent editor={current} />
      <div className="editor-toolbar editor-exports">
        <Button variant="outline" onClick={copyMarkdown}>Копировать Markdown</Button>
        <Button variant="ghost" onClick={downloadMarkdown}>Скачать .md</Button>
        <Button variant="ghost" onClick={writeMarkdown} disabled={saving}>
          {saving ? "Записываем…" : "Сохранить в папку"}
        </Button>
      </div>
      {message && <p className="editor-feedback" role="status">{message}</p>}
    </div>
  );
}
