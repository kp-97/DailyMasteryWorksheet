import { ClipboardCheck, FileText, LayoutGrid } from "lucide-react";
import type { LayoutPreset } from "../../types/worksheet";

interface PresetCardMeta {
  id: LayoutPreset;
  label: string;
  description: string;
  icon: typeof FileText;
}

const PRESETS: PresetCardMeta[] = [
  {
    id: "clean_mastery",
    label: "Clean Mastery",
    description: "Balanced margins, calm callouts, generous work space",
    icon: FileText,
  },
  {
    id: "compact_drill",
    label: "Compact Drill",
    description: "Tighter margins & spacing to fit more practice problems",
    icon: LayoutGrid,
  },
  {
    id: "exam_sheet",
    label: "Exam Sheet",
    description: "Formal mark boxes, total score box, strict page breaks",
    icon: ClipboardCheck,
  },
];

interface LayoutPresetSelectorProps {
  preset: LayoutPreset;
  onChange: (preset: LayoutPreset) => void;
}

export function LayoutPresetSelector({
  preset,
  onChange,
}: LayoutPresetSelectorProps) {
  return (
    <div className="space-y-1.5 border-t border-slate-100 pt-3">
      <span className="text-[11px] font-medium text-slate-600">
        Layout Preset
      </span>
      <div
        role="radiogroup"
        aria-label="Worksheet layout preset"
        className="grid grid-cols-1 gap-2 sm:grid-cols-3"
      >
        {PRESETS.map((item) => {
          const active = preset === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(item.id)}
              className={`flex flex-col items-start rounded-lg border p-2.5 text-left transition ${
                active
                  ? "border-slate-900 bg-slate-900 text-white shadow-2xs"
                  : "border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300 hover:bg-white"
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Icon
                  className={`h-3.5 w-3.5 ${
                    active ? "text-white" : "text-slate-500"
                  }`}
                />
                <span className="text-xs font-semibold">{item.label}</span>
              </div>
              <p
                className={`mt-1 text-[10px] leading-snug ${
                  active ? "text-slate-300" : "text-slate-500"
                }`}
              >
                {item.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
