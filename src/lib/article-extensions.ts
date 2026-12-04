import Image from "@tiptap/extension-image";
import StarterKit from "@tiptap/starter-kit";

export const articleExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3, 4, 5, 6] },
    link: { openOnClick: false, defaultProtocol: "https", enableClickSelection: true },
  }),
  Image.configure({ HTMLAttributes: { loading: "lazy", referrerpolicy: "no-referrer" } }),
];

export function isArticleImage(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}
