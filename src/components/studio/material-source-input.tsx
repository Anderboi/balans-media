import { useState } from "react";
import { Button } from "@/components/ui/button";
import { diskPathSchema, normalizeSource } from "@/lib/material-source";

export function MaterialSourceInput({ id, value, onChange, required = false }: {
  id: string; value: string; onChange: (value: string) => void; required?: boolean;
}) {
  const [feedback, setFeedback] = useState("");
  const path = diskPathSchema.safeParse(value);
  async function copyPath() {
    if (!path.success) return;
    try {
      await navigator.clipboard.writeText(path.data);
      setFeedback("Путь скопирован");
    } catch {
      setFeedback("Выделите путь в поле и скопируйте его вручную.");
    }
  }

  return <>
    <input id={id} type="text" placeholder="https://… или D:\Видео\Ролик.mp4" required={required}
      maxLength={2048} spellCheck={false} autoCapitalize="none" aria-describedby={id + "-hint"}
      value={value} onChange={(event) => {
        setFeedback("");
        onChange(normalizeSource(event.target.value));
      }} />
    <p className="muted" id={id + "-hint"}>Укажите HTTPS-ссылку или полный путь на диске. В карточке сохранится только адрес.</p>
    {path.success && <div className="studio-actions">
      <Button variant="outline" onClick={copyPath}>Скопировать путь</Button>
      <span role="status">{feedback}</span>
    </div>}
  </>;
}
