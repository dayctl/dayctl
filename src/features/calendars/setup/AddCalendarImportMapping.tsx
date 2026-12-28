import { Select } from "../../../design-system/components";
import type { ColumnField, ImportMapping, OpenedImport } from "./transfer.types";

const NONE = "none";

const FIELDS: readonly { id: ColumnField; label: string }[] = [
  { id: "title", label: "Title" },
  { id: "start", label: "Start date" },
  { id: "startTime", label: "Start time" },
  { id: "end", label: "End date" },
  { id: "endTime", label: "End time" },
  { id: "allDay", label: "All day" },
  { id: "location", label: "Location" },
  { id: "description", label: "Description" },
  { id: "repeats", label: "Repeat rule" },
  { id: "timeZone", label: "Time zone" },
];

interface AddCalendarImportMappingProps {
  table: NonNullable<OpenedImport["table"]>;
  mapping: ImportMapping;
  disabled: boolean;
  onChange: (mapping: ImportMapping) => void;
}

export function AddCalendarImportMapping({
  table,
  mapping,
  disabled,
  onChange,
}: AddCalendarImportMappingProps) {
  const options = [
    { value: NONE, label: "Not in this file" },
    ...table.headers.map((header, index) => {
      const example = table.rows.find((row) => row[index]?.trim())?.[index];
      const name = header.trim() || `Column ${index + 1}`;

      return { value: String(index), label: example ? `${name} (${example.slice(0, 24)})` : name };
    }),
  ];

  return (
    <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
      <legend className="mb-2 p-0 text-sm text-secondary">Columns</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 compact:grid-cols-1">
        {FIELDS.map(({ id, label }) => (
          <div key={id} className="grid min-w-0 grid-cols-[6rem_minmax(0,1fr)] items-center gap-2">
            <span className="truncate text-xs text-secondary" aria-hidden="true">
              {label}
            </span>
            <Select
              size="compact"
              label={label}
              disabled={disabled}
              value={mapping[id] === null ? NONE : String(mapping[id])}
              options={options}
              onChange={(value) =>
                onChange({ ...mapping, [id]: value === NONE ? null : Number(value) })
              }
            />
          </div>
        ))}
        <div className="grid min-w-0 grid-cols-[6rem_minmax(0,1fr)] items-center gap-2">
          <span className="truncate text-xs text-secondary" aria-hidden="true">
            Date order
          </span>
          <Select
            size="compact"
            label="Date order"
            disabled={disabled}
            value={mapping.dateOrder}
            options={[
              { value: "dayFirst", label: "Day, month, year" },
              { value: "monthFirst", label: "Month, day, year" },
            ]}
            onChange={(dateOrder) => onChange({ ...mapping, dateOrder })}
          />
        </div>
      </div>
    </fieldset>
  );
}
