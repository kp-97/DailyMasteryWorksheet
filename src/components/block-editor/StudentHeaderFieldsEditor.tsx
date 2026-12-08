import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  BUILTIN_STUDENT_HEADER_IDS,
  createCustomStudentHeaderField,
  resolveStudentHeaderFields,
} from "../../lib/studentHeader";
import type { StudentHeaderField } from "../../types/worksheet";

interface StudentHeaderFieldsEditorProps {
  fields?: StudentHeaderField[];
  onChange: (next: StudentHeaderField[]) => void;
}

export function StudentHeaderFieldsEditor({
  fields,
  onChange,
}: StudentHeaderFieldsEditorProps) {
  const [newLabel, setNewLabel] = useState("");
  const currentFields = resolveStudentHeaderFields(fields);

  const builtInFields = currentFields.filter((f) =>
    BUILTIN_STUDENT_HEADER_IDS.has(f.id)
  );
  const customFields = currentFields.filter(
    (f) => !BUILTIN_STUDENT_HEADER_IDS.has(f.id)
  );

  const toggleField = (id: string) => {
    onChange(
      currentFields.map((f) =>
        f.id === id ? { ...f, enabled: !f.enabled } : f
      )
    );
  };

  const updateLabel = (id: string, label: string) => {
    onChange(
      currentFields.map((f) => (f.id === id ? { ...f, label } : f))
    );
  };

  const removeField = (id: string) => {
    onChange(currentFields.filter((f) => f.id !== id));
  };

  const handleAddCustomField = () => {
    const trimmed = newLabel.trim();
    if (!trimmed) return;
    const created = createCustomStudentHeaderField(trimmed, currentFields);
    onChange([...currentFields, created]);
    setNewLabel("");
  };

  return (
    <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <span className="text-[11px] font-medium text-slate-600">
          Student Header Fields:
        </span>
        {builtInFields.map((field) => (
          <label
            key={field.id}
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700"
          >
            <input
              type="checkbox"
              checked={field.enabled}
              onChange={() => toggleField(field.id)}
              className="rounded border-slate-300 text-slate-900"
            />
            <span>{field.label}</span>
          </label>
        ))}
      </div>

      {customFields.length > 0 && (
        <div className="space-y-1.5 pt-1">
          {customFields.map((field) => (
            <div key={field.id} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={field.enabled}
                onChange={() => toggleField(field.id)}
                aria-label={`Toggle ${field.label || "custom field"}`}
                className="rounded border-slate-300 text-slate-900"
              />
              <input
                type="text"
                value={field.label}
                onChange={(e) => updateLabel(field.id, e.target.value)}
                placeholder="Custom field label..."
                className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
              />
              <button
                type="button"
                title="Remove custom field"
                aria-label={`Remove ${field.label || "custom field"}`}
                onClick={() => removeField(field.id)}
                className="rounded p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5 pt-0.5">
        <input
          type="text"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAddCustomField();
            }
          }}
          placeholder="Add custom field (e.g. Student ID, Teacher)..."
          className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
        />
        <button
          type="button"
          onClick={handleAddCustomField}
          disabled={!newLabel.trim()}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
        >
          <Plus className="h-3 w-3" />
          Add
        </button>
      </div>
    </div>
  );
}
